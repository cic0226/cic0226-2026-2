# Mapeei Push Backend (Vercel Hobby + Firebase Admin SDK)

Backend serverless gratuito para envio de notificações push via **Firebase Cloud Messaging (FCM HTTP v1)** usando `firebase-admin`, sem precisar do plano pago Blaze no Firebase.

## Endpoints
- `POST /api/notificar-chat` — Body: `{ "conversaId": "...", "mensagemId": "..." }`
- `POST /api/notificar-forum` — Body: `{ "forumId": "...", "comentarioId": "..." }` (`comentarioId` opcional)

Ambos exigem header `Authorization: Bearer <Firebase ID Token>`.

## Variável de Ambiente (Vercel)
- `FIREBASE_SERVICE_ACCOUNT_B64`: conteúdo do JSON da conta de serviço do Firebase codificado em Base64 (`base64 -w0 ~/segredos/mapeei-sa.json`).

## Passo a Passo de Deploy (Vercel Hobby)
1. Crie uma conta gratuita (sem cartão) em https://vercel.com/signup.
2. Dentro da pasta `backend/`, autentique e vincule o projeto:
   ```bash
   cd backend
   npx vercel login
   npx vercel link
   ```
3. Cadastre a variável de ambiente de produção sem expor o JSON no terminal:
   ```bash
   base64 -w0 ~/segredos/mapeei-sa.json | npx vercel env add FIREBASE_SERVICE_ACCOUNT_B64 production
   ```
4. Faça o deploy em produção:
   ```bash
   npx vercel deploy --prod
   ```
5. Copie a URL pública retornada e cadastre no EAS (perfil `preview`):
   ```bash
   eas env:create --environment preview --name EXPO_PUBLIC_PUSH_API_URL --value "<URL>" --visibility plaintext
   ```
