# Arquitetura e contratos

## Decisões principais

A UI usa componentes nativos, Expo Router e `StyleSheet`. Não depende de HTML dentro das telas nativas, NativeWind, servidor próprio, Cloud Functions ou Firebase Storage. O Firebase JS SDK foi mantido para uso com Expo Go.

O tema fica em `src/theme/theme.ts`. O cabeçalho do login, as logos e os destaques do início foram reaproveitados do legado. As telas novas usam essa identidade como aproximação, sem afirmar equivalência com frames inacessíveis do Figma.

`AuthContext` observa o Firebase Auth, sincroniza o perfil e só então libera as rotas autenticadas. Contas sem perfil passam por sincronização; falhas de permissão aparecem com opção de tentar novamente ou sair. Não se libera o acesso a dados privados apenas por uma verificação visual: as regras também exigem autenticação/autoria/participação.

## Documentos

| Caminho                                 | Campos                                                                                                                                                                                       |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `usuarios/{uid}`                        | `uid`, `nome`, `email`, `fotoBase64`, `regiao`, `criadoEm`, `atualizadoEm`; pode conservar campos antigos não alterados.                                                                     |
| `perfisPublicos/{uid}`                  | Somente `uid`, `nome`, `fotoBase64`, `atualizadoEm`.                                                                                                                                         |
| `usuarios/{uid}/favoritos/{tipo_refId}` | `tipo` (`regiao`/`forum`), `refId`, `titulo`, `criadoEm`.                                                                                                                                    |
| `usuarios/{uid}/bloqueados/{outroUid}`  | `uid` do bloqueado, `criadoEm`.                                                                                                                                                              |
| `forum/{postId}`                        | `titulo`, `texto`, `autorId`, `categoria`, `regiao`, `criadoEm`, `ultimaAtividade`, `totalComentarios`, `totalCurtidas`, `ultimoComentarioId`, `ultimaCurtidaUid`; após edição: `editadoEm`. |
| `forum/{postId}/comentarios/{id}`       | `autorId`, `texto`, `criadoEm`.                                                                                                                                                              |
| `forum/{postId}/curtidas/{uid}`         | `usuarioId`, `criadoEm`.                                                                                                                                                                     |
| `conversas/{uidMenor:uidMaior}`         | `participantes` (exatamente dois UIDs), `criadoEm`, `atualizadoEm`, `ultimaMensagem`, `ultimaMensagemAutorId`, `ultimaMensagemId`.                                                           |
| `conversas/{id}/mensagens/{messageId}`  | `autorId`, `texto`, `criadoEm`.                                                                                                                                                              |
| `conversas/{id}/leituras/{uid}`         | `mensagemId`, `lidoEm` (timestamp de uma mensagem existente).                                                                                                                                |

As barras indicam caminhos. No Console, crie a coleção e depois o documento, sem colocar o caminho completo como nome da coleção. O aplicativo cria os documentos automaticamente ao executar cada ação; não é necessário criar coleções vazias manualmente.

## Perfil e imagens

A foto principal fica dentro do objeto `usuarios/{uid}` como solicitado. A cópia pública permite buscar autores sem expor o documento privado. Leituras de `usuarios/{uid}` continuam restritas ao dono. A projeção fica visível apenas a membros autenticados, não à internet sem login.

A transação de perfil lê os dois documentos antes de escrever. Nas regras, `getAfter()` exige correspondência de nome/foto no estado final; o cliente não pode publicar um perfil divergente do privado nem acrescentar e-mail/CPF à projeção.

A função `selecionarFotoBase64()` retorna um JPEG pequeno com prefixo data URI. A visualização é feita por `Avatar`; a imagem não precisa ser gravada em arquivo para exibição. Fotos inválidas usam iniciais como fallback. O limite de 180.000 caracteres evita usar o documento como armazenamento de imagens grandes, mas não elimina consumo de armazenamento/banda. O Firestore limita o documento completo a 1 MiB; campos legados também entram nessa conta.

## Publicações, comentários e curtidas

Publicações novas têm autor igual ao UID autenticado. Apenas o autor pode editar o conteúdo; não há exclusão de publicações/comentários nesta etapa.

Um comentário novo e a atualização do contador são gravados juntos. `ultimoComentarioId` vincula o incremento ao documento recém-criado. As regras validam os dois lados: nem um comentário isolado nem um contador inventado são autorizados pelo conjunto entregue.

Curtidas usam um documento por UID. A transação cria/remove esse documento e ajusta o contador. As regras comparam a existência antes/depois e exigem delta exato de +1/-1. Contadores ausentes no legado são tratados como zero; contadores malformados precisam ser corrigidos administrativamente, não mascarados com regras abertas.

Comentários conservam um ID de operação durante a tentativa. Reenviar a mesma tentativa após erro não cria outro comentário nem incrementa novamente, quando o registro anterior já existe com a mesma autoria/texto.

## Conversas privadas

O ID da dupla é determinístico: os UIDs são ordenados e separados por `:`. A validação não permite esse separador dentro de um UID. O mesmo par, em qualquer ordem, abre o mesmo documento. Os dois participantes ficam imutáveis depois da criação.

A lista usa `where('participantes', 'array-contains', uid)` com ordenação descendente por `atualizadoEm`. As regras não funcionam como filtro: a consulta precisa conter a restrição de participante. O índice composto acompanha o projeto.

Mensagem e resumo são escritos na mesma transação, e `ultimaMensagemId` impede resumo inventado sem mensagem correspondente. O ID de envio é reutilizado enquanto o usuário tenta reenviar o mesmo texto após uma falha. Mensagens não podem ser editadas/apagadas nesta entrega.

Os recibos usam o timestamp da mensagem vista, não o instante posterior de gravação. A UI considera foco, aplicativo ativo e visibilidade na lista antes de marcar a leitura. O serviço impede regressão do recibo. Como em qualquer cliente não confiável, o banco não consegue provar que uma pessoa realmente leu o texto; valida somente participante, mensagem existente e timestamp consistente.

Bloquear impede novas mensagens nos dois sentidos, inclusive por chamadas diretas ao Firestore avaliadas pelas regras. O histórico continua legível aos dois participantes. Desbloquear remove apenas o bloqueio do próprio usuário; um bloqueio mantido pelo outro continua valendo.

Privado significa restrito aos participantes pelos clientes sob as regras. **Não há criptografia de ponta a ponta**, e pessoas/sistemas com acesso administrativo ao projeto podem acessar documentos.

## Leitura em tempo real e custos

Os streams de tela usam `onSnapshot` e são encerrados ao perder foco pelo hook `useStream`. Os perfis de autores compartilham um listener por UID enquanto existem componentes assinantes; não é um listener duplicado por cada comentário do mesmo autor. A sessão e os favoritos ficam sob providers.

Feed e listas carregam janelas limitadas com botão de carregar mais (20 itens para posts/comentários/conversas, 40 para mensagens). A janela consultada cresce, em vez de prometer paginação infinita gratuita. Busca/categoria/região no fórum filtram **apenas publicações já carregadas**; não existe busca textual global de todo o banco.

O projeto não exige Cloud Functions, Storage ou credenciais de servidor. Leituras, gravações, verificações por regras e fotos repetidas consomem cotas. Não há promessa de uso ilimitado nem de custo zero em qualquer escala. Referências: documentação oficial listada no README.
