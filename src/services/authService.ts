import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { auth } from './firebase/auth';
import { profileService } from './profileService';
import { notificationService } from './notifications/notificationService';
import { validarEmail, validarSenha, textoObrigatorio, LIMITES } from '@/utils/validation';

export const authService = {
  async cadastrar(nomeInput: string, emailInput: string, senha: string) {
    const nome = textoObrigatorio(nomeInput, 'Nome', LIMITES.nome, 2);
    const email = validarEmail(emailInput);
    validarSenha(senha);
    const result = await createUserWithEmailAndPassword(auth, email, senha);
    await updateProfile(result.user, { displayName: nome });
    await profileService.salvar({ nome, fotoBase64: null, regiao: '' });
    return result.user;
  },
  login(email: string, senha: string) {
    if (!senha) throw new Error('Informe sua senha.');
    return signInWithEmailAndPassword(auth, validarEmail(email), senha);
  },
  recuperarSenha(email: string) {
    return sendPasswordResetEmail(auth, validarEmail(email));
  },
  async logout() {
    if (auth.currentUser?.uid) {
      try {
        await notificationService.desativarDispositivo(auth.currentUser.uid);
      } catch {
        // Não-bloqueante
      }
    }
    return signOut(auth);
  },
};
