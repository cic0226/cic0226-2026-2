import {
  collection,
  doc,
  endAt,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAt,
  Timestamp,
  updateDoc,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { distanceBetween, geohashForLocation, geohashQueryBounds } from 'geofire-common';
import { auth, db } from '@/services/firebase/firebase';
import {
  CATEGORIAS_OCORRENCIA,
  type CategoriaOcorrencia,
} from '@/features/explorar/categorias';
import {
  RAIOS_DISPONIVEIS,
  type CriarOcorrenciaInput,
  type Ocorrencia,
  type RaioOcorrencia,
} from '@/types/models';
import { validarDadosOcorrencia } from '@/utils/validation';

export { validarDadosOcorrencia };

function usuarioId(): string {
  if (!auth.currentUser) {
    throw new Error('Entre na sua conta para continuar.');
  }
  return auth.currentUser.uid;
}

export function mapearOcorrencia(id: string, data: DocumentData): Ocorrencia {
  const categoria =
    typeof data.categoria === 'string' &&
    Object.prototype.hasOwnProperty.call(CATEGORIAS_OCORRENCIA, data.categoria)
      ? (data.categoria as CategoriaOcorrencia)
      : 'outro';

  const raioMetros = (
    RAIOS_DISPONIVEIS.includes(data.raioMetros) ? data.raioMetros : 100
  ) as RaioOcorrencia;

  return {
    id,
    autorId: typeof data.autorId === 'string' ? data.autorId : '',
    titulo: String(data.titulo || ''),
    descricao: String(data.descricao || ''),
    referencia: String(data.referencia || ''),
    categoria,
    latitude: typeof data.latitude === 'number' ? data.latitude : 0,
    longitude: typeof data.longitude === 'number' ? data.longitude : 0,
    geohash: String(data.geohash || ''),
    raioMetros,
    status: data.status === 'resolvida' ? 'resolvida' : 'ativa',
    confirmacoes: typeof data.confirmacoes === 'number' ? data.confirmacoes : 0,
    criadoEm: data.criadoEm ?? null,
    expiraEm: data.expiraEm ?? null,
  };
}

export const ocorrenciasService = {
  async criar(input: CriarOcorrenciaInput): Promise<string> {
    const uid = usuarioId();
    const validado = validarDadosOcorrencia(input);
    const geohash = geohashForLocation([validado.latitude, validado.longitude]);
    const criadoEm = serverTimestamp();
    const expiraEm = Timestamp.fromMillis(Date.now() + 72 * 60 * 60 * 1000);

    const docRef = doc(collection(db, 'ocorrencias'));
    await setDoc(docRef, {
      autorId: uid,
      titulo: validado.titulo,
      descricao: validado.descricao,
      referencia: validado.referencia,
      categoria: validado.categoria,
      latitude: validado.latitude,
      longitude: validado.longitude,
      geohash,
      raioMetros: validado.raioMetros,
      status: 'ativa',
      confirmacoes: 0,
      criadoEm,
      expiraEm,
    });
    return docRef.id;
  },

  async buscarProximas(
    centro: [number, number],
    raioMetros: number = 5000,
  ): Promise<Ocorrencia[]> {
    const bounds = geohashQueryBounds(centro, raioMetros);
    const promises = bounds.map((b) => {
      const q = query(
        collection(db, 'ocorrencias'),
        orderBy('geohash'),
        startAt(b[0]),
        endAt(b[1]),
      );
      return getDocs(q);
    });

    const snapshots = await Promise.all(promises);
    const ocorrenciasPorId = new Map<string, Ocorrencia>();

    for (const snap of snapshots) {
      for (const d of snap.docs) {
        const item = mapearOcorrencia(d.id, d.data());
        if (item.status !== 'ativa') continue;
        if (item.expiraEm && item.expiraEm.toMillis() < Date.now()) continue;

        // distanceBetween retorna km -> converte para metros
        const distanciaKm = distanceBetween(centro, [item.latitude, item.longitude]);
        const distanciaMetros = distanciaKm * 1000;
        if (distanciaMetros <= raioMetros) {
          ocorrenciasPorId.set(item.id, item);
        }
      }
    }

    return Array.from(ocorrenciasPorId.values());
  },

  escutarProximas(
    centro: [number, number],
    raioMetros: number = 5000,
    onUpdate: (itens: Ocorrencia[]) => void,
    onError?: (error: Error) => void,
  ): Unsubscribe {
    const bounds = geohashQueryBounds(centro, raioMetros);
    const docsPorBound = new Map<number, Map<string, Ocorrencia>>();

    const emitir = () => {
      const todos = new Map<string, Ocorrencia>();
      for (const map of docsPorBound.values()) {
        for (const [id, item] of map.entries()) {
          todos.set(id, item);
        }
      }
      onUpdate(Array.from(todos.values()));
    };

    const unsubs = bounds.map((b, index) => {
      docsPorBound.set(index, new Map());
      const q = query(
        collection(db, 'ocorrencias'),
        orderBy('geohash'),
        startAt(b[0]),
        endAt(b[1]),
      );
      return onSnapshot(
        q,
        (snap) => {
          const mapBound = new Map<string, Ocorrencia>();
          for (const d of snap.docs) {
            const item = mapearOcorrencia(d.id, d.data());
            if (item.status !== 'ativa') continue;
            if (item.expiraEm && item.expiraEm.toMillis() < Date.now()) continue;

            const distanciaKm = distanceBetween(centro, [item.latitude, item.longitude]);
            const distanciaMetros = distanciaKm * 1000;
            if (distanciaMetros <= raioMetros) {
              mapBound.set(item.id, item);
            }
          }
          docsPorBound.set(index, mapBound);
          emitir();
        },
        (err) => {
          if (onError) onError(err);
        },
      );
    });

    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  },

  async confirmar(ocorrenciaId: string): Promise<void> {
    const uid = usuarioId();
    const ocorrenciaRef = doc(db, 'ocorrencias', ocorrenciaId);
    const confirmacaoRef = doc(db, 'ocorrencias', ocorrenciaId, 'confirmacoes', uid);

    await runTransaction(db, async (tx) => {
      const confSnap = await tx.get(confirmacaoRef);
      if (confSnap.exists()) {
        throw new Error('Você já confirmou esta ocorrência.');
      }
      const ocoSnap = await tx.get(ocorrenciaRef);
      if (!ocoSnap.exists()) {
        throw new Error('Ocorrência não encontrada.');
      }
      const data = ocoSnap.data();
      const atual = typeof data?.confirmacoes === 'number' ? data.confirmacoes : 0;
      tx.set(confirmacaoRef, { uid, criadoEm: serverTimestamp() });
      tx.update(ocorrenciaRef, { confirmacoes: atual + 1 });
    });
  },

  async resolver(ocorrenciaId: string): Promise<void> {
    const uid = usuarioId();
    const ocorrenciaRef = doc(db, 'ocorrencias', ocorrenciaId);
    const snap = await getDoc(ocorrenciaRef);
    if (!snap.exists()) {
      throw new Error('Ocorrência não encontrada.');
    }
    if (snap.data()?.autorId !== uid) {
      throw new Error('Apenas o autor pode resolver esta ocorrência.');
    }
    await updateDoc(ocorrenciaRef, { status: 'resolvida' });
  },

  async jaConfirmou(ocorrenciaId: string): Promise<boolean> {
    if (!auth.currentUser) return false;
    const uid = auth.currentUser.uid;
    const snap = await getDoc(doc(db, 'ocorrencias', ocorrenciaId, 'confirmacoes', uid));
    return snap.exists();
  },
};
