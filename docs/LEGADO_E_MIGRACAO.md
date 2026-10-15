# Legado, compatibilidade e migração

## Base utilizada

O ZIP recebido continha a pasta externa `cic0226-2026-2` e uma cópia interna `cic0226-2026-2/mapeei`. A interna forneceu a base mais completa de autenticação, configuração Firebase e imagens. A nova entrega é independente; o arquivo original não foi alterado.

Foram preservados o projeto Firebase configurado no `.env`, o provedor de e-mail/senha, a coleção `usuarios`, os campos de identificação já utilizados e os assets de login/início. Não foram copiados o `node_modules`, caches, telas de demonstração sem integração ou credenciais administrativas.

Não foi feita inspeção dos documentos do seu banco em produção. Os adaptadores abaixo são compatibilidade de leitura com formatos conhecidos, não comprovação de que todos os documentos reais já seguem o esquema.

## Usuários existentes

No primeiro login na nova versão, `profileService.garantirPerfil` lê o documento privado e cria/sincroniza `perfisPublicos/{uid}`. O nome e a foto existentes são aproveitados quando possível. A leitura aceita `fotoBase64` e, como fallback, `avatarBase64`; também aceita Base64 bruto de JPEG, PNG ou WebP e acrescenta o prefixo.

Fotos fora do limite ou malformadas recebem avatar de iniciais. Campos antigos não são apagados: `avatarBase64` original permanece no documento se já existia. Ao remover a foto nova, `fotoBase64` deve permanecer explicitamente `null`; isso não pode ressuscitar automaticamente o avatar antigo.

**Antes de conversar com uma conta antiga, essa conta precisa entrar ao menos uma vez na nova versão**, para disponibilizar sua projeção pública. Não foi incluído um script com credenciais Admin para publicar todos os perfis de terceiros. Contas com UIDs personalizados contendo caracteres fora de letras, números, `_` e `-` exigem revisão do contrato de IDs antes de usar chat; UIDs comuns gerados pelo Firebase são o alvo desta implementação.

## Publicações e comentários anteriores

A leitura de publicação aceita `titulo` ou `title`; o texto aceita `texto`, `descricao` ou `conteudo`. Comentários aceitam `texto` ou `comentario`. `autorNome` antigo funciona como fallback visual, mas não autoriza ações em nome de terceiros.

**Não se infere UID a partir do nome do autor.** Sem `autorId` confiável, a publicação mostra um autor genérico e não inventa uma conversa ou permissão de edição.

Verifique no Console, com backup e permissão administrativa adequada:

| Documento                     | Campos a verificar                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `forum/{id}`                  | `ultimaAtividade` e `criadoEm` como Timestamp; `autorId` quando conhecido; contadores inteiros não negativos; categoria válida. |
| `forum/{id}/comentarios/{id}` | `criadoEm` como Timestamp, texto e `autorId` real.                                                                              |
| `usuarios/{uid}`              | Nome válido, e-mail correspondente à conta, foto razoavelmente pequena; tamanho total abaixo do limite do Firestore.            |

Consultas com `orderBy` não retornam documentos que não tenham o campo ordenado. Portanto, posts sem `ultimaAtividade` e comentários sem `criadoEm` podem existir no banco e não aparecer na listagem. Um fallback no JavaScript não corrige documentos excluídos pela consulta.

Se faltarem timestamps, normalize administrativamente usando datas conhecidas e registrando o critério empregado. Se faltarem contadores mas já houver comentários/curtidas, conte os documentos existentes antes de preencher; não sobrescreva tudo com zero. Não invente datas/autorias históricas nem altere dados em massa sem cópia/validação.

Conversas usam o novo esquema `conversas/{uidA:uidB}`. Não houve importação de histórico de outros esquemas de chat que possam existir fora do ZIP.

## Publicação segura da mudança

Teste primeiro em `demo-mapeei`, valide as regras e os fluxos com duas contas e guarde as regras/índices existentes. Depois coordene a substituição do cliente e das regras. As novas regras recusam escritas no formato antigo que não respeitem a consistência dos documentos.

Não corrija erro de permissão com `allow read, write: if true`, nem abrindo toda a coleção de usuários. A tela do aplicativo já explica falhas de sincronização e permite tentar novamente depois de corrigir a configuração.
