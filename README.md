# CineDiario 🎬

Meu diário de bolso de cinema: um PWA intimista para registrar os filmes que
assisto — nota, review, onde vi, com quem, como eu estava — e enxergar meu
histórico inteiro sem pagar assinatura.

**Usar agora:** https://gustavobenabraham.github.io/cinediario/
No iPhone, abra no Safari → Compartilhar → **Adicionar à Tela de Início**.
Funciona offline depois de instalado.

## Por que eu fiz

Eu registro filmes há anos e sempre esbarrei no mesmo muro: as estatísticas
boas (diretores, países, décadas, ano a ano) ficam atrás de plano pago nas
plataformas de diário de cinema. O CineDiario nasceu para resolver isso do meu
jeito: uma caderneta pessoal, privada, com **estatísticas completas e
gratuitas** — e os dados morando no meu aparelho, não num servidor de ninguém.

## O que ele faz

- **Registrar sessão**: título, ano, diretor, gênero, país, data, nota de meia
  em meia estrela, review, onde assistiu, com quem, humor, reassistida,
  curtida e tags.
- **Diário cronológico** com busca e filtros (5 estrelas, com review, curtidos,
  reassistidas), agrupado por mês.
- **Quero ver** (watchlist), **listas** próprias e prateleira de **4 favoritos**.
- **Números**: estatísticas completas com seletor por ano — assistidos, sessões,
  nota média, reviews, curtidos, reassistidas, watchlist, listas, distribuição
  de notas, sessões por mês/ano/dia da semana, rankings de diretores, gêneros,
  países e décadas, cinco/meia estrela recentes, favoritos e horas assistidas
  quando a duração estiver salva. Tudo calculado no aparelho.
- **Importação**: backup próprio (.json) e os CSVs de exportação do Letterboxd
  (`diary.csv`, `ratings.csv`, `watched.csv`, `watchlist.csv`, `reviews.csv`),
  com deduplicação — importar de novo não duplica, e as reviews preenchem as
  sessões existentes.
- **Exportação**: backup completo em JSON e diário em CSV, para o histórico
  nunca ficar preso no app.

## Privacidade

Não há backend, conta, rastreamento nem analytics. A versão pública contém só
o código do app, vazia. Existe também uma versão pessoal em `/pessoal/`, sem
importação/exportação, cujo histórico inicial viaja **cifrado**
(PBKDF2 + AES-GCM) e só é decifrado no aparelho do dono, com a senha dele —
o repositório nunca contém os dados em texto claro. Depois da primeira
abertura, tudo fica no IndexedDB do aparelho.

## Busca de filmes (OMDb)

Ao registrar um filme ou adicionar à lista de quero ver, dá para buscar pelo
título usando a [OMDb API](https://www.omdbapi.com/) e preencher diretor,
gênero, país e pôster automaticamente. É opcional: pegue uma chave gratuita em
[omdbapi.com/apikey.aspx](https://www.omdbapi.com/apikey.aspx) e cole em
**Dados → Busca de filmes (OMDb)** dentro do app. A chave fica salva **só no
seu aparelho** — nunca no código nem no backup.

## Tecnologia

HTML, CSS e JavaScript vanilla — sem framework e sem etapa de build.
PWA com `manifest.webmanifest` e service worker (cache do app shell para uso
offline), interface mobile-first pensada para iPhone, dados em IndexedDB.

## Rodar localmente

Sirva a pasta com qualquer servidor estático, por exemplo:

```bash
python3 -m http.server 8000
```

e abra `http://localhost:8000`.

---

Feito por [Gustavo Ben Abraham Silva](https://github.com/GustavoBenAbraham) —
desenvolvedor back-end Java em formação, cinéfilo em tempo integral.
