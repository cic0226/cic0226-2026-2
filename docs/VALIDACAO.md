# Validação da entrega

Data de preparação: 15/10/2026.

## Executado no ambiente desta entrega

| Verificação                                                            | Resultado                                                                                                                      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Leitura/inspeção do ZIP legado                                         | Realizada; configuração cliente e imagens aproveitadas.                                                                        |
| `npm test`                                                             | **62 testes passaram; 0 falhas.** Utilitários e serviços TypeScript reais executados com mock de Firestore.                    |
| `npm run check:source`                                                 | **51 fontes TS/TSX**, 170 imports locais e 5 referências de assets verificados; JSONs válidos.                                 |
| Checagem auxiliar TypeScript com as dependências disponíveis do legado | Dois diagnósticos: ausência de `expo-image-picker` e `expo-image-manipulator`. Nenhum outro erro foi reportado nessa checagem. |
| Sintaxe do arquivo de testes de regras                                 | `node --check` aprovado.                                                                                                       |

Os testes unitários incluem validação de e-mail/senha, IDs simétricos e não ambíguos de conversa, limites de foto/texto, leitura de avatares legados, datas inválidas, autoria baseada em sessão, gravação conjunta de mensagem/resumo, comentário/contador, alternância de curtida, reenvio idempotente e sincronização de perfil privado/público sem copiar e-mail/CPF.

O mock não avalia regras nem reproduz concorrência, rede, persistência ou infraestrutura Firebase. Aprovação nesses testes não comprova esses aspectos.

## O que não foi executado

O ambiente não conseguiu obter pacotes adicionais pela rede. A checagem auxiliar usou tipos presentes no legado SDK 54, **não uma instalação do SDK 57**. As versões-alvo foram conferidas na documentação oficial, mas o `npm install`, o `expo-doctor`, a verificação integral de tipos com SDK 57 e a compilação Metro final precisam ser executados na máquina de destino. Não se incluiu lockfile fabricado, módulos simulados de imagem no aplicativo ou suposto build de produção.

Também não foram executados: Expo Go em aparelho, simuladores Android/iOS, seleção real de imagem, entrega real de e-mail, comunicação com o Firebase do usuário, deploy de regras/índices e comparação de pixels com o Figma.

`tests/firestore/rules.test.mjs` contém **31 cenários de integração de segurança preparados, mas não executados aqui**. Eles cobrem acesso anônimo, isolamento de perfil, projeção pública, autoria, contador forjado, curtida duplicada, imutabilidade, leitura da dupla, terceiro participante, consulta sem filtro, bloqueio e recibos. Antes de publicar as regras, execute a suíte no emulador e revise qualquer falha.

## Limites funcionais desta etapa

- Visual aproximado a partir do legado, sem garantia de fidelidade ao protótipo inacessível.
- Catálogo inicial de seis regiões e conteúdo editorial local, sem API de imóveis, mapa, estatísticas ou eventos.
- Busca no fórum somente na janela carregada; não é pesquisa global do Firestore.
- Autenticação por e-mail/senha. Não inclui CPF, Apple/Google, alteração de e-mail ou fluxo de verificação de e-mail.
- Chat de texto, sem anexos, áudio, chamada, notificação push ou criptografia ponta a ponta.
- Sem exclusão/edição de comentários e mensagens; sem exclusão de publicação/conta, moderação administrativa, denúncia ou controle robusto de abuso/rate limiting.
- Não fornece uma fila offline durável de mensagens: transações exigem conexão; o compositor preserva a tentativa na tela enquanto ela estiver montada.
- Não é um aplicativo homologado para distribuição nas lojas. O entregável é código-fonte para continuar o desenvolvimento no Expo Go.

O roteiro completo de aceite está em `CHECKLIST.md`. As etapas seguintes são validar integração real/emulada e ajustar a interface com frames acessíveis do Figma, sem reescrever os serviços já separados da UI.
