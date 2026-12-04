# Checklist de aceitação - executar localmente

Estes itens são um roteiro; **não estão marcados como executados**. Prefira inicialmente os emuladores Auth/Firestore, com duas contas descartáveis A e B. Uma terceira conta C serve para testes de isolamento de dados.

## Ambiente

- [ ] Node compatível, `npm install`, `npx expo install --check` e `npx expo-doctor` sem incompatibilidades.
- [ ] `npm run typecheck`, `npm run check:source` e `npm test` aprovados com as dependências instaladas.
- [ ] `npm run test:rules` aprovado no emulador.
- [ ] Aplicativo aberto no Android e no iOS com Expo Go SDK 57 compatível.
- [ ] Confirmado se está usando `demo-mapeei` ou o projeto real; sem `.env.local` esquecido.

## Conta e foto

- [ ] Criar A, fechar/reabrir o aplicativo e conferir persistência da sessão.
- [ ] Recusar senha curta, e-mail inválido e confirmação diferente.
- [ ] Recuperar senha e verificar a mensagem sem expor se a conta existe.
- [ ] Selecionar foto, cancelar a seleção, escolher outra e salvar.
- [ ] Confirmar `usuarios/A.fotoBase64` como data URI JPEG e a projeção `perfisPublicos/A` sem e-mail/CPF.
- [ ] Atualizar nome/foto e conferir a mudança ao visualizar autores na conta B.
- [ ] Remover a foto e confirmar que um `avatarBase64` legado não reaparece.
- [ ] Negar permissão à galeria e verificar mensagem compreensível.
- [ ] Sair e testar que telas privadas não ficam acessíveis por voltar/deep link.

## Fórum

- [ ] A publica; B visualiza o post com nome/foto reais de A.
- [ ] B comenta; A recebe o comentário sem recarregar a tela.
- [ ] O contador aumenta uma vez para cada comentário; simular falha/reenvio sem duplicar.
- [ ] B curte/descurte; A visualiza a mudança do contador.
- [ ] A edita seu post; B não recebe botão de edição e não consegue editar por chamada direta.
- [ ] Buscar palavra com/sem acentos e entender que a busca cobre os itens carregados.
- [ ] Carregar mais publicações e comentários.
- [ ] Favoritar e desfavoritar post/região; conferir isolamento entre A e B.

## Conversa privada

- [ ] B toca no autor A de um post/comentário e abre o chat.
- [ ] A abre B pelo fórum; ambas as contas usam exatamente a mesma conversa.
- [ ] Enviar mensagens em ambos os sentidos; conferir texto, horário, bolha e autor.
- [ ] Conferir resumo e indicação de mensagem não lida na lista de conversas.
- [ ] Ler mensagem com a tela focada; conferir recibo no outro dispositivo.
- [ ] Rolar para mensagens antigas e verificar que uma nova mensagem fora da área visível não é imediatamente marcada como lida.
- [ ] Deixar o app em segundo plano e conferir que isso não marca uma mensagem nova como lida.
- [ ] Desconectar a rede durante envio; texto permanece para tentar novamente, sem criar cópias da mesma tentativa.
- [ ] Bloquear B em A; novas mensagens devem ser recusadas para ambos, inclusive via chamada direta do SDK.
- [ ] O histórico continua disponível depois do bloqueio; desbloquear restabelece envio somente se não houver bloqueio oposto.
- [ ] C não consegue ler a conversa A:B ou sua subcoleção de mensagens (testar com as regras, não apenas escondendo o menu).
- [ ] O teclado não cobre o compositor e as áreas seguras funcionam nos dois sistemas.

## Legado e visual

- [ ] Entrar em uma conta antiga, conferir migração de nome/foto e manutenção de campos privados.
- [ ] Verificar documentos antigos sem campo de ordenação e aplicar a revisão descrita no guia de migração.
- [ ] Comparar os frames Figma exportados com as telas reais, incluindo tamanhos, tipografia, espaçamentos, estados vazios/erros e destinos dos cliques.
- [ ] Antes de disponibilização pública, definir moderação, exclusão de conta/dados e política de privacidade do produto. A tela informativa atual não substitui esses fluxos.
