# Notificações Push com Firebase Cloud Messaging (FCM) no Mapeei

Este documento descreve a arquitetura, configuração e testes das notificações push (FCM) implementadas para o **Chat** e o **Fórum** no aplicativo Mapeei.

---

## 1. Arquitetura da Solução

```
[Dispositivo Android / iOS]
       │
       ▼ (1. Permissão + Obtenção de Token FCM nativo)
[expo-notifications]
       │
       ▼ (2. Registro no Firestore)
[Coleção: usuarios/{uid}/dispositivos/{deviceId}]
       ▲
       │ (4. Busca tokens ativos do destinatário)
[Cloud Functions (Node.js)] ◄─── (3. Gatilhos Firestore ao criar Mensagem ou Comentário)
       │
       ▼ (5. Envio seguro via Firebase Admin SDK)
[FCM - Firebase Cloud Messaging]
       │
       ▼ (6. Entrega ao aparelho)
[Notificação Push no Dispositivo] ──► Toque abre Deep Link (/conversa/[uid] ou /forum/[id])
```

- **Cliente Móvel**: utiliza `expo-notifications` para solicitar permissões não-bloqueantes, criar canais de notificação no Android e registrar os tokens FCM no Firestore vinculados ao `auth.currentUser.uid`.
- **Compatibilidade Web**: implementado stub seguro em `notificationService.web.ts` garantindo que o bundle web não importe nem execute código nativo.
- **Servidor / Cloud Functions**: dispara notificações usando credenciais administrativas do Firebase Admin SDK, sem expor chaves ou segredos no aplicativo cliente.
- **Segurança no Firestore**: regras em `firestore.rules` asseguram que cada usuário pode gerenciar apenas seus próprios dispositivos em `usuarios/{uid}/dispositivos/{deviceId}`.

---

## 2. Eventos e Comportamento

### Chat
- **Gatilho**: criação de documento em `conversas/{conversaId}/mensagens/{messageId}`.
- **Destinatário**: o participante da conversa que não é o autor da mensagem.
- **Validações**:
  - Não notifica o próprio autor.
  - Verifica se o destinatário bloqueou o remetente (`usuarios/{destinatarioId}/bloqueados/{remetenteId}`).
- **Conteúdo**: Nome do remetente no título e prévia do texto no corpo.
- **Canal Android**: `chat` (prioridade máxima, vibração, som e luz com a cor `#8D2857`).
- **Ao tocar**: abre diretamente a conversa com o remetente (`/conversa/[uid]`).

### Fórum
- **Gatilho 1 (Comentários)**: criação de documento em `forum/{postId}/comentarios/{commentId}`.
  - Notifica o autor do tópico (se não for quem comentou), participantes que já comentaram no tópico e usuários que favoritaram o tópico.
  - Não notifica o autor do comentário.
  - Ao tocar: abre o tópico do fórum (`/forum/[id]`).
- **Gatilho 2 (Publicações)**: criação de documento em `forum/{postId}`.
  - Notifica os usuários que acompanham/favoritaram a região da publicação.
  - Não notifica o autor da publicação.
  - Ao tocar: abre o tópico do fórum (`/forum/[id]`).

---

## 3. Configurações no Firebase Console e EAS

### 3.1. Firebase Console (Projeto: mapeei-9fa68)
1. Acesse o **Firebase Console** -> **Configurações do Projeto** -> **Geral**.
2. No app Android (`com.rafaeljbone.mapeei`), baixe o arquivo `google-services.json`.
3. Coloque o arquivo `google-services.json` na raiz do projeto (o arquivo já está ignorado no `.gitignore`).
4. Em **Cloud Messaging**, verifique se a **API Firebase Cloud Messaging (V1)** está ativada.

### 3.2. EAS Build e Credenciais
1. No arquivo `app.config.js`, a chave `android.googleServicesFile` já está configurada dinamicamente para ler `./google-services.json` ou da variável `GOOGLE_SERVICES_JSON`.
2. Para gerar a build de desenvolvimento (Development Build):
   ```bash
   npx eas-cli build --profile development --platform android
   ```
3. O EAS vinculará automaticamente o `google-services.json` durante a compilação remota ou local.

---

## 4. Deploy das Cloud Functions

As Cloud Functions estão organizadas no diretório `functions/`:

1. Entre no diretório e instale as dependências:
   ```bash
   cd functions
   npm install
   ```

2. Para testar com emuladores locais:
   ```bash
   npm run serve
   ```

3. Para fazer o deploy em produção no Firebase:
   ```bash
   npm run deploy
   # ou da raiz:
   firebase deploy --only functions
   ```

---

## 5. Como Testar

### 5.1. No Expo Go (Interface e Notificações Locais)
> **Atenção:** conforme documentado pela Expo, o Expo Go não suporta o recebimento de push remotos do FCM no Android a partir do SDK 53.
- O aplicativo detecta o ambiente e solicita permissões normalmente.
- Para validar a exibição visual e o som da notificação no dispositivo, utilize a função de teste local:
  ```ts
  import { notificationService } from '@/services/notifications/notificationService';

  await notificationService.enviarNotificacaoLocal({
    titulo: 'Nova mensagem',
    corpo: 'Teste de notificação local no Mapeei',
    dados: { tipo: 'chat', conversaId: 'conversa_teste', remetenteId: 'outro_uid' },
    canalId: 'chat',
  });
  ```

### 5.2. No Development Build (Dispositivo Físico com FCM Real)
1. Instale o APK gerado via `eas build --profile development` no dispositivo físico Android.
2. Faça login com o usuário A no dispositivo físico.
3. No Firestore, verifique a criação do documento em `usuarios/{uidA}/dispositivos/{deviceId}` com o campo `fcmToken`.
4. Em outro dispositivo ou pelo Firebase Console / emulador, faça o usuário B enviar uma mensagem para o usuário A.
5. O dispositivo do usuário A receberá a notificação push nativa com título, som e canal configurados.
6. Ao tocar na notificação, o aplicativo será aberto diretamente na conversa com o usuário B.

---

## 6. Arquivos do Módulo

| Arquivo | Descrição |
|---|---|
| `src/services/notifications/types.ts` | Definições de tipos, payloads de deep linking e preferências. |
| `src/services/notifications/notificationService.ts` | Serviço principal nativo (permissões, FCM, canais e deep linking). |
| `src/services/notifications/notificationService.web.ts` | Stub seguro para ambiente Web sem dependências nativas. |
| `src/context/AuthContext.tsx` | Registro automático do dispositivo ao autenticar usuário. |
| `src/services/authService.ts` | Desativação do token do dispositivo no logout. |
| `app/(app)/_layout.tsx` | Registro de ouvintes de notificação para deep linking. |
| `app.config.js` | Configuração do plugin `expo-notifications` e `googleServicesFile`. |
| `firestore.rules` | Regras de segurança para subcoleção `usuarios/{uid}/dispositivos/{deviceId}`. |
| `functions/package.json` | Dependências das Cloud Functions (`firebase-admin`, `firebase-functions`). |
| `functions/src/index.ts` | Triggers do Firestore para Chat e Fórum com envio multicast e limpeza de tokens. |
| `firebase.json` | Configuração do serviço de Cloud Functions e emulador. |
