"use strict";
/* CineDiario — diário de bolso de cinema. Dados 100% no aparelho (IndexedDB). */

const FAVORITOS_SEED = [
  { title: "Memórias de um Assassino", year: 2003 },
  { title: "Harakiri", year: 1962 },
  { title: "Swing Girls", year: 2004 },
  { title: "O Homem de Palha", year: 1973 },
];
const ALIASES = {
  "memories of murder|2003": "memórias de um assassino|2003",
  "the wicker man|1973": "o homem de palha|1973",
};

let estado = { films: [], entries: [], watchlist: [], lists: [] };
let abaAtual = "inicio";
let buscaDiario = "", filtroDiario = "todos";
let buscaQueroVer = "";
let listaAbertaId = null;
let periodoNumeros = "tudo";

const $ = (s, el) => (el || document).querySelector(s);
const app = $("#app");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const chaveFilme = (t, y) => {
  const k = (t || "").trim().toLowerCase() + "|" + (y || "");
  return ALIASES[k] || k;
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- IndexedDB ---------- */
function abrirBanco() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("cinediario", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function lerEstado() {
  const db = await abrirBanco();
  return new Promise((resolve) => {
    const tx = db.transaction("kv", "readonly").objectStore("kv").get("estado");
    tx.onsuccess = () => resolve(tx.result || null);
    tx.onerror = () => resolve(null);
  });
}
let salvando = null;
function salvar() {
  clearTimeout(salvando);
  salvando = setTimeout(async () => {
    const db = await abrirBanco();
    db.transaction("kv", "readwrite").objectStore("kv").put(estado, "estado");
  }, 150);
}

/* ---------- Modelo ---------- */
function acharOuCriarFilme(dados) {
  const k = chaveFilme(dados.title, dados.year);
  let f = estado.films.find((x) => chaveFilme(x.title, x.year) === k);
  if (!f) {
    f = { id: uid(), title: dados.title, year: dados.year ?? null,
      director: dados.director || "", genre: dados.genre || "",
      country: dados.country || "", poster: dados.poster || "",
      runtime: dados.runtime || null,
      imdbId: dados.imdbId || "", liked: !!dados.liked,
      favorite: false, favOrder: null };
    estado.films.push(f);
  } else {
    if (dados.director && !f.director) f.director = dados.director;
    if (dados.genre && !f.genre) f.genre = dados.genre;
    if (dados.country && !f.country) f.country = dados.country;
    if (dados.poster) f.poster = dados.poster;
    if (dados.runtime) f.runtime = dados.runtime;
    if (dados.imdbId) f.imdbId = dados.imdbId;
    if (dados.liked) f.liked = true;
  }
  return f;
}
const filmePorId = (id) => estado.films.find((f) => f.id === id);
function semearFavoritos() {
  FAVORITOS_SEED.forEach((fav, i) => {
    const f = acharOuCriarFilme(fav);
    f.favorite = true; f.favOrder = i;
  });
}
function estrelas(nota) {
  if (!nota) return "";
  const cheias = Math.floor(nota), meia = nota % 1 >= 0.5;
  return "★".repeat(cheias) + (meia ? "½" : "");
}
function fmtData(iso) {
  if (!iso) return "sem data";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.remove("oculto");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add("oculto"), 3200);
}

/* ---------- Estatísticas ---------- */
const dividirValores = (valor) => String(valor || "")
  .split(",").map((v) => v.trim()).filter(Boolean);
function estatisticas(periodo = "tudo") {
  const anoAtual = new Date().getFullYear();
  const anoPeriodo = periodo === "tudo" ? null : Number(periodo);
  const entradas = anoPeriodo
    ? estado.entries.filter((e) => e.date && +e.date.slice(0, 4) === anoPeriodo)
    : estado.entries;
  const assistidos = new Set(entradas.map((e) => e.filmId));
  const avaliadas = entradas.filter((e) => e.rating);
  const filmesAvaliados = new Set(avaliadas.map((e) => e.filmId));
  const nesteAno = new Set(estado.entries
    .filter((e) => e.date && +e.date.slice(0, 4) === anoAtual).map((e) => e.filmId));
  const media = avaliadas.length
    ? avaliadas.reduce((s, e) => s + e.rating, 0) / avaliadas.length : 0;
  const distribuicao = {};
  for (let n = 0.5; n <= 5; n += 0.5) distribuicao[n] = 0;
  avaliadas.forEach((e) => { distribuicao[e.rating] = (distribuicao[e.rating] || 0) + 1; });

  const contarPor = (fn, dividir = false) => {
    const mapa = new Map();
    assistidos.forEach((id) => {
      const bruto = fn(filmePorId(id) || {});
      const valores = dividir ? dividirValores(bruto) : (bruto ? [bruto] : []);
      [...new Set(valores)].forEach((v) => mapa.set(v, (mapa.get(v) || 0) + 1));
    });
    return [...mapa.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"));
  };
  const faltantes = (campo) => [...assistidos]
    .filter((id) => !(filmePorId(id) || {})[campo]).length;

  const anoGrafico = anoPeriodo || anoAtual;
  const porMes = Array(12).fill(0);
  const porDiaSemana = Array(7).fill(0);
  const porAno = new Map();
  estado.entries.forEach((e) => {
    if (!e.date) return;
    const ano = +e.date.slice(0, 4);
    porAno.set(ano, (porAno.get(ano) || 0) + 1);
  });
  entradas.forEach((e) => {
    if (!e.date) return;
    if (+e.date.slice(0, 4) === anoGrafico) porMes[+e.date.slice(5, 7) - 1]++;
    const [a, m, d] = e.date.split("-").map(Number);
    porDiaSemana[new Date(a, m - 1, d).getDay()]++;
  });
  const anosDisponiveis = [...porAno.keys()].sort((a, b) => b - a);

  let minutos = 0, sessoesComDuracao = 0;
  entradas.forEach((e) => {
    const duracao = Number((filmePorId(e.filmId) || {}).runtime);
    if (duracao > 0) { minutos += duracao; sessoesComDuracao++; }
  });
  const recentesPorNota = (nota) => entradas
    .filter((e) => e.rating === nota)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .slice(0, 8);

  return {
    periodo, anoPeriodo, anoGrafico, anosDisponiveis,
    total: assistidos.size, avaliados: filmesAvaliados.size,
    registros: entradas.length,
    datados: entradas.filter((e) => e.date).length,
    nesteAno: nesteAno.size, media, distribuicao,
    generos: contarPor((f) => f.genre, true),
    diretores: contarPor((f) => f.director, true),
    paises: contarPor((f) => f.country, true),
    decadas: contarPor((f) => f.year ? Math.floor(f.year / 10) * 10 + "s" : "")
      .sort((a, b) => parseInt(a[0]) - parseInt(b[0])),
    porMes, porDiaSemana,
    porAno: [...porAno.entries()].sort((a, b) => a[0] - b[0])
      .map(([ano, n]) => [String(ano), n]),
    anoAtual,
    curtidos: [...assistidos].filter((id) => (filmePorId(id) || {}).liked).length,
    reassistidas: entradas.filter((e) => e.rewatch).length,
    reviews: entradas.filter((e) => e.review && e.review.trim()).length,
    horas: minutos ? minutos / 60 : 0,
    sessoesComDuracao,
    faltamDiretor: faltantes("director"),
    faltamGenero: faltantes("genre"),
    faltamPais: faltantes("country"),
    faltamPoster: faltantes("poster"),
    melhores: recentesPorNota(5),
    piores: recentesPorNota(0.5),
  };
}

/* ---------- Pôster ---------- */
function htmlMini(f) {
  if (f && f.poster)
    return `<span class="mini com-poster"><img src="${esc(f.poster)}" alt="" loading="lazy"
      onerror="this.parentNode.classList.remove('com-poster');this.remove()"></span>`;
  return `<span class="mini">${esc(f && f.year ? f.year : "")}</span>`;
}
function htmlPosterGrande(f) {
  if (!f || !f.poster) return "";
  return `<img class="poster-grande" src="${esc(f.poster)}" alt="Pôster de ${esc(f.title)}"
    onerror="this.remove()">`;
}

/* ---------- Busca OMDb (chave só no aparelho) ---------- */
const CHAVE_OMDB = "cinediario-omdb-key";
const lerChaveOMDb = () => { try { return localStorage.getItem(CHAVE_OMDB) || ""; } catch { return ""; } };
async function omdb(params) {
  const chave = lerChaveOMDb();
  if (!chave) throw new Error("sem-chave");
  const url = "https://www.omdbapi.com/?" + new URLSearchParams({ ...params, apikey: chave });
  let resp;
  try { resp = await fetch(url); }
  catch { throw new Error("offline"); }
  if (resp.status === 401) throw new Error("chave-invalida");
  if (resp.status === 429) throw new Error("cota");
  if (!resp.ok) throw new Error("rede");
  const dados = await resp.json();
  if (dados.Response === "False") {
    const erro = (dados.Error || "").toLowerCase();
    if (erro.includes("invalid api key")) throw new Error("chave-invalida");
    if (erro.includes("limit")) throw new Error("cota");
    if (erro.includes("not found")) return { Search: [], totalResults: "0" };
    throw new Error(dados.Error || "rede");
  }
  return dados;
}
function mensagemErroOMDb(err) {
  const msgs = {
    "sem-chave": "Para buscar filmes, cole sua chave gratuita da OMDb em Dados → Busca de filmes (OMDb).",
    "chave-invalida": "Chave OMDb inválida ou ainda não ativada. Confira em Dados → Busca de filmes (OMDb) — a ativação chega por e-mail.",
    "cota": "Cota diária gratuita da OMDb atingida. Tente de novo amanhã ou preencha na mão.",
    "offline": "Sem conexão agora. A busca precisa de internet; o resto do diário funciona offline.",
    "rede": "A OMDb não respondeu direito agora. Tente de novo em instantes.",
  };
  return msgs[err.message] || "Algo deu errado na busca. Você pode preencher na mão.";
}
function htmlBuscaOMDb(prefixo) {
  return `<div class="busca-omdb">
    <label for="${prefixo}-busca">Buscar filme (OMDb)</label>
    <div class="busca-omdb-linha">
      <input id="${prefixo}-busca" type="search" autocomplete="off"
        placeholder="Digite o título, ex.: Suspiria" aria-label="Buscar filme na OMDb">
      <select id="${prefixo}-tipo" aria-label="Tipo de busca">
        <option value="movie" selected>Filmes</option>
        <option value="series">Séries</option>
        <option value="">Tudo</option>
      </select>
    </div>
    <div id="${prefixo}-resultados" class="omdb-resultados" aria-live="polite"></div>
    <p class="suave pequeno">Achou o filme? Toque nele que eu preencho título, ano, diretor,
    gênero, país e pôster. Tudo continua editável.</p>
  </div>`;
}
function ligarBuscaOMDb(prefixo, aoEscolher) {
  const campo = document.getElementById(prefixo + "-busca");
  const tipo = document.getElementById(prefixo + "-tipo");
  const caixa = document.getElementById(prefixo + "-resultados");
  if (!campo || !caixa) return;
  let timer = null, pagina = 1, termoAtual = "", total = 0, buscando = false;
  const tipoRotulo = (t) => ({ movie: "filme", series: "série", episode: "episódio" }[t] || t || "");
  function itemHTML(r) {
    const poster = r.Poster && r.Poster !== "N/A" ? r.Poster : "";
    return `<button type="button" class="omdb-item" data-imdb="${esc(r.imdbID)}">
      ${poster ? `<img src="${esc(poster)}" alt="" loading="lazy" onerror="this.remove()">`
               : `<span class="omdb-sem-poster">${esc(r.Year || "")}</span>`}
      <span class="omdb-corpo"><b>${esc(r.Title)}</b>
      <span>${esc(r.Year || "")}${r.Type ? " · " + esc(tipoRotulo(r.Type)) : ""}</span></span>
    </button>`;
  }
  function ligarItens() {
    caixa.querySelectorAll("[data-imdb]").forEach((b) =>
      b.addEventListener("click", async () => {
        b.disabled = true;
        try {
          const d = await omdb({ i: b.dataset.imdb, plot: "short" });
          const limpo = (v) => (v && v !== "N/A" ? v : "");
          aoEscolher({
            title: limpo(d.Title), year: parseInt(d.Year, 10) || null,
            director: limpo(d.Director), genre: limpo(d.Genre),
            country: limpo(d.Country),
            poster: limpo(d.Poster), imdbId: d.imdbID || b.dataset.imdb,
            runtime: parseInt(d.Runtime, 10) || null,
          });
          caixa.innerHTML = `<p class="omdb-ok">Preenchido a partir da OMDb. Confira e ajuste se quiser. ✓</p>`;
        } catch (err) {
          caixa.innerHTML = `<p class="omdb-erro">${esc(mensagemErroOMDb(err))}</p>`;
        }
      }));
  }
  async function buscar(mais) {
    if (buscando) return;
    const termo = campo.value.trim();
    if (termo.length < 3) {
      caixa.innerHTML = termo ? `<p class="suave pequeno">Digite pelo menos 3 letras…</p>` : "";
      return;
    }
    if (!lerChaveOMDb()) {
      caixa.innerHTML = `<p class="omdb-erro">${esc(mensagemErroOMDb(new Error("sem-chave")))}</p>`;
      return;
    }
    buscando = true;
    if (!mais) { pagina = 1; termoAtual = termo; caixa.innerHTML = `<p class="suave pequeno">Buscando…</p>`; }
    try {
      const params = { s: termoAtual, page: String(pagina) };
      if (tipo.value) params.type = tipo.value;
      const dados = await omdb(params);
      const resultados = dados.Search || [];
      total = parseInt(dados.totalResults, 10) || resultados.length;
      if (!resultados.length && !mais) {
        caixa.innerHTML = `<p class="suave pequeno">Nenhum filme encontrado para “${esc(termoAtual)}”.
          Tente o título original em inglês.</p>`;
        return;
      }
      const html = resultados.map(itemHTML).join("");
      const mostrados = caixa.querySelectorAll("[data-imdb]").length + resultados.length;
      const botaoMais = mostrados < total
        ? `<button type="button" class="btn-sec omdb-mais">Mostrar mais (${mostrados} de ${total})</button>` : "";
      if (mais) {
        const antigo = caixa.querySelector(".omdb-mais");
        if (antigo) antigo.remove();
        caixa.insertAdjacentHTML("beforeend", html + botaoMais);
      } else caixa.innerHTML = html + botaoMais;
      ligarItens();
      const btnMais = caixa.querySelector(".omdb-mais");
      if (btnMais) btnMais.addEventListener("click", () => { pagina++; buscar(true); });
    } catch (err) {
      caixa.innerHTML = `<p class="omdb-erro">${esc(mensagemErroOMDb(err))}</p>`;
    } finally { buscando = false; }
  }
  campo.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => buscar(false), 450);
  });
  tipo.addEventListener("change", () => buscar(false));
}

/* ---------- Telas ---------- */
function htmlRegistro(e) {
  const f = filmePorId(e.filmId) || { title: "?", year: "" };
  const meta = [fmtData(e.date), f.director, e.rewatch ? "reassistida" : "",
    f.liked ? "♥" : ""].filter(Boolean).join(" · ");
  return `<button class="registro" type="button" data-registro="${e.id}">
    ${htmlMini(f)}
    <span class="corpo">
      <span class="titulo">${esc(f.title)}${f.year ? ` <span class="suave">(${f.year})</span>` : ""}</span>
      <span class="meta" style="display:block">${esc(meta)}</span>
      ${e.rating ? `<span class="estrelas">${estrelas(e.rating)}</span>` : ""}
      ${e.review ? `<span class="review-trecho" style="display:block">${esc(e.review)}</span>` : ""}
    </span></button>`;
}
function ligarRegistros(el) {
  el.querySelectorAll("[data-registro]").forEach((b) =>
    b.addEventListener("click", () => abrirRegistro(b.dataset.registro)));
}

function telaInicio() {
  const s = estatisticas();
  const favoritos = estado.films.filter((f) => f.favorite)
    .sort((a, b) => (a.favOrder ?? 99) - (b.favOrder ?? 99)).slice(0, 4);
  const recentes = [...estado.entries].filter((e) => e.date)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  app.innerHTML = `
    <div class="grade-numeros">
      <div class="numero"><b>${s.total}</b><span>filmes assistidos</span></div>
      <div class="numero"><b>${s.nesteAno}</b><span>em ${s.anoAtual}</span></div>
      <div class="numero"><b>${s.media ? s.media.toFixed(1).replace(".", ",") : "—"}</b><span>nota média</span></div>
    </div>
    <h2>Meus favoritos</h2>
    <div class="prateleira">
      ${favoritos.map((f) => `<button class="capa ${f.poster ? "com-poster" : ""}" type="button" data-fav="${f.id}">
        ${f.poster ? `<img src="${esc(f.poster)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
        <span class="capa-texto"><b>${esc(f.title)}</b><span>${esc(f.year || "")}</span></span></button>`).join("")}
    </div>
    ${s.total === 0 ? `<div class="cartao" style="margin-top:22px">
      <h3 style="margin-top:0">Sua caderneta está esperando</h3>
      <p class="suave">Registre o último filme que você viu no botão <b>+</b>, ou traga seu
      histórico inteiro importando o backup ou os CSVs de exportação do Letterboxd.</p>
      <button class="btn" type="button" id="btn-importar-inicio">Importar meu histórico</button>
    </div>` : ""}
    <h2>Últimas sessões</h2>
    ${recentes.length ? recentes.map(htmlRegistro).join("")
      : `<div class="vazio"><span class="grande">🎞️</span>Nenhuma sessão registrada ainda.<br>Que filme você viu por último?</div>`}`;
  ligarRegistros(app);
  const bi = $("#btn-importar-inicio");
  if (bi) bi.addEventListener("click", abrirDados);
  app.querySelectorAll("[data-fav]").forEach((b) =>
    b.addEventListener("click", () => abrirFilme(b.dataset.fav)));
}

function telaDiario() {
  const filtros = [["todos", "Todos"], ["5", "5 estrelas"], ["review", "Com review"],
    ["curtidos", "Curtidos ♥"], ["reassistidas", "Reassistidas"]];
  let lista = [...estado.entries].sort((a, b) =>
    (b.date || "").localeCompare(a.date || ""));
  if (filtroDiario === "5") lista = lista.filter((e) => e.rating === 5);
  if (filtroDiario === "review") lista = lista.filter((e) => e.review);
  if (filtroDiario === "curtidos")
    lista = lista.filter((e) => (filmePorId(e.filmId) || {}).liked);
  if (filtroDiario === "reassistidas") lista = lista.filter((e) => e.rewatch);
  if (buscaDiario) {
    const q = buscaDiario.toLowerCase();
    lista = lista.filter((e) => {
      const f = filmePorId(e.filmId) || {};
      return (f.title + " " + (f.director || "") + " " + (e.review || "") + " " + (e.tags || ""))
        .toLowerCase().includes(q);
    });
  }
  const grupos = new Map();
  lista.slice(0, 300).forEach((e) => {
    const chave = e.date ? e.date.slice(0, 7) : "sem-data";
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(e);
  });
  const nomeMes = (chave) => {
    if (chave === "sem-data") return "Sem data";
    const [a, m] = chave.split("-");
    return new Date(+a, +m - 1, 1).toLocaleDateString("pt-BR",
      { month: "long", year: "numeric" });
  };
  app.innerHTML = `
    <input class="busca" id="busca-diario" type="search" placeholder="Buscar filme, diretor, review…"
      value="${esc(buscaDiario)}" aria-label="Buscar no diário">
    <div class="chips">${filtros.map(([v, r]) =>
      `<button type="button" class="chip ${filtroDiario === v ? "ativa" : ""}" data-filtro="${v}">${r}</button>`).join("")}</div>
    <p class="suave pequeno">${lista.length} registro(s)${lista.length > 300 ? " — mostrando os 300 mais recentes" : ""}</p>
    ${lista.length ? [...grupos.entries()].map(([chave, itens]) =>
      `<h3 style="text-transform:capitalize">${esc(nomeMes(chave))}</h3>` +
      itens.map(htmlRegistro).join("")).join("")
      : `<div class="vazio"><span class="grande">📖</span>Nada por aqui com esse filtro.</div>`}`;
  const busca = $("#busca-diario");
  busca.addEventListener("input", () => {
    buscaDiario = busca.value;
    const pos = busca.selectionStart;
    telaDiario();
    const nova = $("#busca-diario"); nova.focus(); nova.setSelectionRange(pos, pos);
  });
  app.querySelectorAll("[data-filtro]").forEach((b) =>
    b.addEventListener("click", () => { filtroDiario = b.dataset.filtro; telaDiario(); }));
  ligarRegistros(app);
}

function telaQueroVer() {
  let itens = estado.watchlist.map((w) => ({ w, f: filmePorId(w.filmId) }))
    .filter((x) => x.f);
  if (buscaQueroVer) {
    const q = buscaQueroVer.toLowerCase();
    itens = itens.filter((x) => x.f.title.toLowerCase().includes(q));
  }
  app.innerHTML = `
    <input class="busca" id="busca-qv" type="search" placeholder="Buscar na lista de quero ver…"
      value="${esc(buscaQueroVer)}" aria-label="Buscar em quero ver">
    <p class="suave pequeno">${estado.watchlist.length} filme(s) esperando</p>
    <button class="btn-sec" type="button" id="btn-add-qv">+ Adicionar filme</button>
    <div style="margin-top:14px">
    ${itens.length ? itens.slice(0, 300).map(({ f }) => `
      <button class="registro" type="button" data-qv="${f.id}">
        ${htmlMini(f)}
        <span class="corpo"><span class="titulo">${esc(f.title)}</span>
        <span class="meta" style="display:block">${esc(f.director || "")}</span></span>
      </button>`).join("")
      : `<div class="vazio"><span class="grande">🍿</span>Nenhum filme esperando.<br>Adicione o próximo da fila.</div>`}
    </div>`;
  const busca = $("#busca-qv");
  busca.addEventListener("input", () => {
    buscaQueroVer = busca.value;
    const pos = busca.selectionStart;
    telaQueroVer();
    const nova = $("#busca-qv"); nova.focus(); nova.setSelectionRange(pos, pos);
  });
  $("#btn-add-qv").addEventListener("click", () => abrirFormQueroVer());
  app.querySelectorAll("[data-qv]").forEach((b) =>
    b.addEventListener("click", () => abrirFilme(b.dataset.qv)));
}

function telaListas() {
  if (listaAbertaId) {
    const lista = estado.lists.find((l) => l.id === listaAbertaId);
    if (lista) {
      const filmes = lista.items.map(filmePorId).filter(Boolean);
      app.innerHTML = `
        <button class="btn-fantasma" type="button" id="voltar-listas">← Listas</button>
        <h2>${esc(lista.name)}</h2>
        <p class="suave pequeno">${filmes.length} filme(s)</p>
        ${filmes.map((f, i) => `
          <button class="registro" type="button" data-item="${f.id}">
            <span class="mini-pos">${i + 1}</span>${htmlMini(f)}
            <span class="corpo"><span class="titulo">${esc(f.title)}</span>
            <span class="meta" style="display:block">${esc(f.year || "")} ${esc(f.director || "")}</span></span>
          </button>`).join("") || `<div class="vazio">Lista vazia por enquanto.</div>`}
        <div class="acoes">
          <button class="btn-sec" type="button" id="add-na-lista">+ Adicionar filme</button>
          <button class="btn-perigo" type="button" id="apagar-lista">Apagar lista</button>
        </div>`;
      $("#voltar-listas").addEventListener("click", () => { listaAbertaId = null; telaListas(); });
      $("#add-na-lista").addEventListener("click", () => abrirFormItemLista(lista.id));
      $("#apagar-lista").addEventListener("click", () => {
        if (confirm(`Apagar a lista "${lista.name}"? Os filmes continuam no diário.`)) {
          estado.lists = estado.lists.filter((l) => l.id !== lista.id);
          listaAbertaId = null; salvar(); telaListas(); toast("Lista apagada.");
        }
      });
      app.querySelectorAll("[data-item]").forEach((b) =>
        b.addEventListener("click", () => abrirFilme(b.dataset.item)));
      return;
    }
    listaAbertaId = null;
  }
  app.innerHTML = `
    <h2 style="margin-top:6px">Minhas listas</h2>
    <button class="btn-sec" type="button" id="nova-lista">+ Nova lista</button>
    <div style="margin-top:12px">
    ${estado.lists.length ? estado.lists.map((l) => `
      <button class="lista-item" type="button" data-lista="${l.id}">
        <b>${esc(l.name)}</b><span>${l.items.length} filme(s)</span>
      </button>`).join("")
      : `<div class="vazio"><span class="grande">🗂️</span>Nenhuma lista ainda.<br>Que tal “terror asiático” ou “para rever”?</div>`}
    </div>`;
  $("#nova-lista").addEventListener("click", abrirFormLista);
  app.querySelectorAll("[data-lista]").forEach((b) =>
    b.addEventListener("click", () => { listaAbertaId = b.dataset.lista; telaListas(); window.scrollTo(0, 0); }));
}

function barras(pares, limite, vazio) {
  const top = pares.slice(0, limite || 10);
  if (!top.length)
    return `<p class="suave pequeno">${esc(vazio || "Sem dados ainda neste período.")}</p>`;
  const max = Math.max(...top.map((p) => p[1]), 1);
  return `<div class="barras">${top.map(([rotulo, n]) => `
    <div class="barra-linha"><span title="${esc(rotulo)}">${esc(rotulo)}</span>
      <span class="barra"><i style="width:${Math.max(2, Math.round(n / max * 100))}%"></i></span>
      <span class="barra-valor">${n}</span></div>`).join("")}</div>`;
}
function secaoNumeros(titulo, conteudo, nota) {
  return `<section class="secao-numeros"><div class="secao-cabecalho">
    <h3>${esc(titulo)}</h3>${nota ? `<span>${esc(nota)}</span>` : ""}</div>${conteudo}</section>`;
}
function gradePosterEntradas(entradas, vazio) {
  if (!entradas.length) return `<p class="suave pequeno">${esc(vazio)}</p>`;
  return `<div class="grade-posters">${entradas.map((e) => {
    const f = filmePorId(e.filmId) || { title: "?", year: "" };
    return `<button class="poster-card" type="button" data-registro="${e.id}">
      <span class="poster-moldura">${f.poster
        ? `<img src="${esc(f.poster)}" alt="" loading="lazy" onerror="this.remove()">`
        : `<span class="poster-tipografico"><b>${esc(f.title)}</b><span>${esc(f.year || "")}</span></span>`}
      </span>
      <span class="poster-legenda"><b>${esc(f.title)}</b>
      <span>${esc(f.year || "")}${e.date ? " · " + esc(fmtData(e.date)) : ""}</span></span>
    </button>`;
  }).join("")}</div>`;
}

function telaNumeros() {
  if (periodoNumeros !== "tudo" &&
      !estado.entries.some((e) => e.date && e.date.startsWith(periodoNumeros + "-")))
    periodoNumeros = "tudo";
  const s = estatisticas(periodoNumeros);
  const geral = estatisticas("tudo");
  const meses = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const dias = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  const maiorDia = Math.max(...s.porDiaSemana);
  const diaTop = maiorDia ? dias[s.porDiaSemana.indexOf(maiorDia)] : "—";
  const favoritos = estado.films.filter((f) => f.favorite)
    .sort((a, b) => (a.favOrder ?? 99) - (b.favOrder ?? 99)).slice(0, 4);
  const faltantes = [
    s.faltamDiretor ? `${s.faltamDiretor} sem diretor` : "",
    s.faltamGenero ? `${s.faltamGenero} sem gênero` : "",
    s.faltamPais ? `${s.faltamPais} sem país` : "",
    s.faltamPoster ? `${s.faltamPoster} sem capa` : "",
  ].filter(Boolean);
  const rotuloPeriodo = s.anoPeriodo ? `em ${s.anoPeriodo}` : "em todo o diário";

  app.innerHTML = `
    <div class="titulo-tela"><div><p class="olho">Estatísticas completas</p>
      <h2>Meus números</h2></div><span class="selo-pro">grátis</span></div>
    <div class="chips chips-periodo" role="tablist" aria-label="Período das estatísticas">
      <button type="button" class="chip ${periodoNumeros === "tudo" ? "ativa" : ""}" data-periodo="tudo">Tudo</button>
      ${s.anosDisponiveis.map((ano) => `<button type="button"
        class="chip ${String(ano) === periodoNumeros ? "ativa" : ""}" data-periodo="${ano}">${ano}</button>`).join("")}
    </div>
    <p class="suave pequeno periodo-nota">Mostrando ${rotuloPeriodo}. Watchlist e listas são sempre o total atual.</p>

    <div class="grade-numeros grade-numeros-pro">
      <div class="numero numero-destaque"><b>${s.total}</b><span>filmes assistidos</span></div>
      <div class="numero"><b>${s.registros}</b><span>sessões registradas</span></div>
      <div class="numero"><b>${s.nesteAno}</b><span>em ${s.anoAtual}</span></div>
      <div class="numero"><b>${s.media ? s.media.toFixed(2).replace(".", ",") : "—"}</b><span>nota média</span></div>
      <div class="numero"><b>${s.reviews}</b><span>reviews escritas</span></div>
      <div class="numero"><b>${s.curtidos}</b><span>curtidos ♥</span></div>
      <div class="numero"><b>${s.reassistidas}</b><span>reassistidas</span></div>
      <div class="numero"><b>${estado.watchlist.length}</b><span>na watchlist</span></div>
      <div class="numero"><b>${estado.lists.length}</b><span>listas</span></div>
      ${s.horas ? `<div class="numero"><b>${Math.round(s.horas).toLocaleString("pt-BR")}h</b>
        <span>assistidas · ${s.sessoesComDuracao} sessões com duração</span></div>` : ""}
      <div class="numero"><b>${esc(diaTop)}</b><span>dia mais comum</span></div>
    </div>

    ${secaoNumeros("Distribuição de notas",
      barras(Object.entries(s.distribuicao).reverse().map(([n, c]) => [estrelas(+n), c]), 10,
        "Nenhuma nota registrada neste período."),
      `${s.avaliados} filmes avaliados`)}
    ${secaoNumeros(`Sessões por mês em ${s.anoGrafico}`,
      barras(meses.map((m, i) => [m, s.porMes[i]]), 12, "Nenhuma sessão datada neste ano."))}
    ${secaoNumeros("Sessões por ano", barras(s.porAno.slice(-16), 16,
      "Registre datas no diário para ver sua linha do tempo."))}
    ${secaoNumeros("Dia da semana",
      barras(dias.map((d, i) => [d, s.porDiaSemana[i]]), 7,
        "Nenhuma sessão datada neste período."))}

    ${faltantes.length ? `<div class="aviso-dados"><div><b>Dados ainda incompletos</b>
      <p>${esc(faltantes.join(" · "))}. Os rankings abaixo usam só o que já está preenchido.</p></div>
      <button class="btn-sec" type="button" id="completar-dados">Completar dados</button></div>` : ""}

    ${secaoNumeros("Diretores mais assistidos", barras(s.diretores, 12,
      "Diretores ainda não preenchidos neste período."))}
    ${secaoNumeros("Gêneros mais assistidos", barras(s.generos, 12,
      "Gêneros ainda não preenchidos neste período."))}
    ${secaoNumeros("Países", barras(s.paises, 12,
      "Países ainda não preenchidos neste período."))}
    ${secaoNumeros("Décadas dos filmes", barras(s.decadas, 16,
      "Anos dos filmes ainda não preenchidos."))}

    ${secaoNumeros("Cinco estrelas recentes",
      gradePosterEntradas(s.melhores, "Nenhum filme 5 estrelas neste período."))}
    ${secaoNumeros("Meia estrela recentes",
      gradePosterEntradas(s.piores, "Nenhum filme meia estrela neste período."))}
    ${secaoNumeros("Favoritos", favoritos.length ? `<div class="prateleira">
      ${favoritos.map((f) => `<button class="capa ${f.poster ? "com-poster" : ""}" type="button" data-fav="${f.id}">
        ${f.poster ? `<img src="${esc(f.poster)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
        <span class="capa-texto"><b>${esc(f.title)}</b><span>${esc(f.year || "")}</span></span></button>`).join("")}
      </div>` : `<p class="suave pequeno">Nenhum favorito escolhido ainda.</p>`)}

    <p class="suave pequeno rodape-numeros">Tudo calculado no seu aparelho, a partir do seu diário.
    ${geral.total} filmes assistidos no total, sem assinatura e sem mandar seus dados para fora.</p>`;

  app.querySelectorAll("[data-periodo]").forEach((b) =>
    b.addEventListener("click", () => { periodoNumeros = b.dataset.periodo; telaNumeros(); }));
  const completar = $("#completar-dados");
  if (completar) completar.addEventListener("click", abrirDados);
  app.querySelectorAll("[data-fav]").forEach((b) =>
    b.addEventListener("click", () => abrirFilme(b.dataset.fav)));
  ligarRegistros(app);
}

const TELAS = { inicio: telaInicio, diario: telaDiario, querover: telaQueroVer,
  listas: telaListas, numeros: telaNumeros };
function mostrarAba(aba) {
  abaAtual = aba;
  document.querySelectorAll(".abas button").forEach((b) =>
    b.classList.toggle("ativa", b.dataset.aba === aba));
  TELAS[aba]();
  window.scrollTo(0, 0);
}

/* ---------- Folha (modal) ---------- */
function abrirFolha(html) {
  $("#folha-conteudo").innerHTML = html;
  $("#folha").classList.remove("oculto");
  document.body.style.overflow = "hidden";
}
function fecharFolha() {
  $("#folha").classList.add("oculto");
  document.body.style.overflow = "";
}
$("#folha").addEventListener("click", (e) => {
  if (e.target.hasAttribute("data-fechar")) fecharFolha();
});

function abrirRegistro(entryId) {
  const e = estado.entries.find((x) => x.id === entryId);
  if (!e) return;
  const f = filmePorId(e.filmId) || {};
  const contexto = [["Onde", e.whereWatched], ["Com quem", e.withWhom],
    ["Humor", e.mood], ["Tags", e.tags]].filter(([, v]) => v);
  abrirFolha(`
    ${htmlPosterGrande(f)}
    <h2 style="margin-top:0">${esc(f.title)} <span class="suave">(${esc(f.year || "")})</span></h2>
    <p class="suave">${esc([f.director, f.genre, f.country].filter(Boolean).join(" · "))}</p>
    <p>${e.rating ? `<span class="estrelas" style="font-size:22px">${estrelas(e.rating)}</span>` : ""}
       <span class="suave">assistido em ${fmtData(e.date)}${e.rewatch ? " · reassistida" : ""}${f.liked ? " · ♥" : ""}</span></p>
    ${contexto.length ? `<p class="suave pequeno">${contexto.map(([k, v]) => `${k}: ${esc(v)}`).join(" · ")}</p>` : ""}
    ${e.review ? `<div class="review-completa">${esc(e.review)}</div>`
      : `<p class="suave">Sem review nesta sessão.</p>`}
    <div class="acoes">
      <button class="btn" type="button" id="editar-registro">Editar</button>
      <button class="btn-sec" type="button" id="fechar-registro">Fechar</button>
    </div>`);
  $("#fechar-registro").addEventListener("click", fecharFolha);
  $("#editar-registro").addEventListener("click", () => abrirFormRegistro(e));
}

function abrirFilme(filmId) {
  const f = filmePorId(filmId);
  if (!f) return;
  const registros = estado.entries.filter((e) => e.filmId === filmId)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const naWatchlist = estado.watchlist.some((w) => w.filmId === filmId);
  abrirFolha(`
    ${htmlPosterGrande(f)}
    <h2 style="margin-top:0">${esc(f.title)} <span class="suave">(${esc(f.year || "")})</span></h2>
    <p class="suave">${esc([f.director, f.genre, f.country].filter(Boolean).join(" · ") || "Sem detalhes ainda")}</p>
    <p>${f.favorite ? "⭐ favorito · " : ""}${f.liked ? "♥ curtido · " : ""}${naWatchlist ? "na lista de quero ver" : ""}</p>
    ${registros.length ? `<h3>Suas sessões</h3>` + registros.map(htmlRegistro).join("")
      : `<p class="suave">Você ainda não registrou uma sessão deste filme.</p>`}
    <div class="acoes">
      <button class="btn" type="button" id="registrar-este">Registrar sessão</button>
      <button class="btn-sec" type="button" id="alternar-curtida">${f.liked ? "Descurtir" : "Curtir ♥"}</button>
      <button class="btn-sec" type="button" id="alternar-favorito">${f.favorite ? "Tirar dos favoritos" : "Favoritar ⭐"}</button>
      ${naWatchlist ? `<button class="btn-sec" type="button" id="tirar-qv">Tirar de quero ver</button>`
        : `<button class="btn-sec" type="button" id="por-qv">Quero ver</button>`}
    </div>`);
  ligarRegistros($("#folha-conteudo"));
  $("#registrar-este").addEventListener("click", () =>
    abrirFormRegistro(null, f));
  $("#alternar-curtida").addEventListener("click", () => {
    f.liked = !f.liked; salvar(); abrirFilme(filmId); TELAS[abaAtual]();
  });
  $("#alternar-favorito").addEventListener("click", () => {
    if (f.favorite) { f.favorite = false; f.favOrder = null; }
    else {
      const favs = estado.films.filter((x) => x.favorite);
      if (favs.length >= 4) { toast("A prateleira tem 4 lugares — tire um antes."); return; }
      f.favorite = true; f.favOrder = favs.length;
    }
    salvar(); abrirFilme(filmId); TELAS[abaAtual]();
  });
  const porQv = $("#por-qv"), tirarQv = $("#tirar-qv");
  if (porQv) porQv.addEventListener("click", () => {
    estado.watchlist.push({ filmId, added: new Date().toISOString().slice(0, 10) });
    salvar(); abrirFilme(filmId); TELAS[abaAtual](); toast("Adicionado a quero ver.");
  });
  if (tirarQv) tirarQv.addEventListener("click", () => {
    estado.watchlist = estado.watchlist.filter((w) => w.filmId !== filmId);
    salvar(); abrirFilme(filmId); TELAS[abaAtual]();
  });
}

/* ---------- Formulários ---------- */
function abrirFormRegistro(entrada, filmePre) {
  const f = entrada ? filmePorId(entrada.filmId) : filmePre;
  const e = entrada || {};
  let nota = e.rating || 0;
  abrirFolha(`
    <h2 style="margin-top:0">${entrada ? "Editar sessão" : "Registrar filme"}</h2>
    ${entrada ? "" : htmlBuscaOMDb("fr")}
    <form id="form-registro">
      <input type="hidden" id="fr-poster" value="${esc(f ? f.poster || "" : "")}">
      <input type="hidden" id="fr-runtime" value="${esc(f ? f.runtime || "" : "")}">
      <input type="hidden" id="fr-imdb" value="${esc(f ? f.imdbId || "" : "")}">
      <div id="fr-poster-preview">${f && f.poster ? `<img class="poster-preview" src="${esc(f.poster)}" alt="">` : ""}</div>
      <label for="fr-titulo">Título *</label>
      <input id="fr-titulo" required value="${esc(f ? f.title : "")}" autocomplete="off">
      <div class="duas">
        <div><label for="fr-ano">Ano</label>
        <input id="fr-ano" type="number" inputmode="numeric" min="1888" max="2100" value="${esc(f && f.year ? f.year : "")}"></div>
        <div><label for="fr-data">Data assistida</label>
        <input id="fr-data" type="date" value="${esc(e.date || new Date().toISOString().slice(0, 10))}"></div>
      </div>
      <label>Sua nota</label>
      <div class="nota-estrelas" id="fr-estrelas" role="radiogroup" aria-label="Nota">
        ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-estrela="${n}" aria-label="${n} estrela(s)">★</button>`).join("")}
        <span class="nota-valor" id="fr-nota-valor"></span>
      </div>
      <p class="suave pequeno">Toque de novo na mesma estrela para meia estrela. Toque em 1 duas vezes para limpar.</p>
      <label for="fr-review">Review</label>
      <textarea id="fr-review" placeholder="O que esse filme fez com você?">${esc(e.review || "")}</textarea>
      <div class="duas">
        <div><label for="fr-onde">Onde assistiu</label>
        <input id="fr-onde" value="${esc(e.whereWatched || "")}" placeholder="cinema, streaming…"></div>
        <div><label for="fr-comquem">Com quem</label>
        <input id="fr-comquem" value="${esc(e.withWhom || "")}" placeholder="sozinho, esposa…"></div>
      </div>
      <div class="duas">
        <div><label for="fr-humor">Humor</label>
        <input id="fr-humor" value="${esc(e.mood || "")}" placeholder="como você estava?"></div>
        <div><label for="fr-tags">Tags</label>
        <input id="fr-tags" value="${esc(e.tags || "")}" placeholder="separadas por vírgula"></div>
      </div>
      <div class="duas">
        <div><label for="fr-diretor">Diretor(a)</label>
        <input id="fr-diretor" value="${esc(f ? f.director || "" : "")}"></div>
        <div><label for="fr-genero">Gênero</label>
        <input id="fr-genero" value="${esc(f ? f.genre || "" : "")}" placeholder="terror, drama…"></div>
      </div>
      <label for="fr-pais">País</label>
      <input id="fr-pais" value="${esc(f ? f.country || "" : "")}">
      <div class="marcadores">
        <label><input type="checkbox" id="fr-reassistida" ${e.rewatch ? "checked" : ""}> Reassistida</label>
        <label><input type="checkbox" id="fr-curtido" ${f && f.liked ? "checked" : ""}> Curtido ♥</label>
      </div>
      <div class="acoes">
        <button class="btn" type="submit">${entrada ? "Salvar" : "Guardar no diário"}</button>
        ${entrada ? `<button class="btn-perigo" type="button" id="apagar-registro">Apagar</button>` : ""}
      </div>
    </form>`);
  const pintarEstrelas = () => {
    document.querySelectorAll("#fr-estrelas button").forEach((b) => {
      b.classList.toggle("cheia", +b.dataset.estrela <= Math.ceil(nota) && nota > 0);
      b.textContent = (+b.dataset.estrela === Math.ceil(nota) && nota % 1 === 0.5) ? "⯨" : "★";
    });
    $("#fr-nota-valor").textContent = nota ? String(nota).replace(".", ",") : "sem nota";
  };
  pintarEstrelas();
  document.querySelectorAll("#fr-estrelas button").forEach((b) =>
    b.addEventListener("click", () => {
      const n = +b.dataset.estrela;
      if (nota === n) nota = n - 0.5;
      else if (nota === n - 0.5 && n === 1) nota = 0;
      else nota = n;
      if (nota < 0.5) nota = 0;
      pintarEstrelas();
    }));
  if (!entrada) ligarBuscaOMDb("fr", (d) => {
    if (d.title) $("#fr-titulo").value = d.title;
    if (d.year) $("#fr-ano").value = d.year;
    if (d.director) $("#fr-diretor").value = d.director;
    if (d.genre) $("#fr-genero").value = d.genre;
    if (d.country) $("#fr-pais").value = d.country;
    $("#fr-poster").value = d.poster || "";
    $("#fr-runtime").value = d.runtime || "";
    $("#fr-imdb").value = d.imdbId || "";
    $("#fr-poster-preview").innerHTML = d.poster
      ? `<img class="poster-preview" src="${esc(d.poster)}" alt="">` : "";
  });
  const apagar = $("#apagar-registro");
  if (apagar) apagar.addEventListener("click", () => {
    if (confirm("Apagar este registro do diário?")) {
      estado.entries = estado.entries.filter((x) => x.id !== entrada.id);
      salvar(); fecharFolha(); TELAS[abaAtual](); toast("Registro apagado.");
    }
  });
  $("#form-registro").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const titulo = $("#fr-titulo").value.trim();
    if (!titulo) return;
    const filme = acharOuCriarFilme({
      title: titulo,
      year: $("#fr-ano").value ? +$("#fr-ano").value : null,
      director: $("#fr-diretor").value.trim(),
      genre: $("#fr-genero").value.trim(),
      country: $("#fr-pais").value.trim(),
      poster: $("#fr-poster").value.trim(),
      runtime: Number($("#fr-runtime").value) || null,
      imdbId: $("#fr-imdb").value.trim(),
      liked: $("#fr-curtido").checked,
    });
    filme.liked = $("#fr-curtido").checked;
    const dados = {
      filmId: filme.id,
      date: $("#fr-data").value || null,
      rating: nota || null,
      review: $("#fr-review").value.trim(),
      whereWatched: $("#fr-onde").value.trim(),
      withWhom: $("#fr-comquem").value.trim(),
      mood: $("#fr-humor").value.trim(),
      tags: $("#fr-tags").value.trim(),
      rewatch: $("#fr-reassistida").checked,
    };
    if (entrada) Object.assign(entrada, dados);
    else estado.entries.push({ id: uid(), ...dados });
    estado.watchlist = estado.watchlist.filter((w) => w.filmId !== filme.id);
    salvar(); fecharFolha(); TELAS[abaAtual]();
    toast(entrada ? "Sessão atualizada." : "Guardado no seu diário. 🎬");
  });
}

function abrirFormQueroVer() {
  abrirFolha(`
    <h2 style="margin-top:0">Adicionar a quero ver</h2>
    ${htmlBuscaOMDb("qv")}
    <form id="form-qv">
      <input type="hidden" id="qv-poster" value="">
      <input type="hidden" id="qv-runtime" value="">
      <input type="hidden" id="qv-imdb" value="">
      <div id="qv-poster-preview"></div>
      <label for="qv-titulo">Título *</label><input id="qv-titulo" required autocomplete="off">
      <div class="duas">
        <div><label for="qv-ano">Ano</label><input id="qv-ano" type="number" min="1888" max="2100"></div>
        <div><label for="qv-diretor">Diretor(a)</label><input id="qv-diretor"></div>
      </div>
      <div class="duas">
        <div><label for="qv-genero">Gênero</label><input id="qv-genero"></div>
        <div><label for="qv-pais">País</label><input id="qv-pais"></div>
      </div>
      <div class="acoes"><button class="btn" type="submit">Adicionar</button></div>
    </form>`);
  ligarBuscaOMDb("qv", (d) => {
    if (d.title) $("#qv-titulo").value = d.title;
    if (d.year) $("#qv-ano").value = d.year;
    if (d.director) $("#qv-diretor").value = d.director;
    if (d.genre) $("#qv-genero").value = d.genre;
    if (d.country) $("#qv-pais").value = d.country;
    $("#qv-poster").value = d.poster || "";
    $("#qv-runtime").value = d.runtime || "";
    $("#qv-imdb").value = d.imdbId || "";
    $("#qv-poster-preview").innerHTML = d.poster
      ? `<img class="poster-preview" src="${esc(d.poster)}" alt="">` : "";
  });
  $("#form-qv").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const filme = acharOuCriarFilme({ title: $("#qv-titulo").value.trim(),
      year: $("#qv-ano").value ? +$("#qv-ano").value : null,
      director: $("#qv-diretor").value.trim(),
      genre: $("#qv-genero").value.trim(),
      country: $("#qv-pais").value.trim(),
      poster: $("#qv-poster").value.trim(),
      runtime: Number($("#qv-runtime").value) || null,
      imdbId: $("#qv-imdb").value.trim() });
    if (!estado.watchlist.some((w) => w.filmId === filme.id))
      estado.watchlist.push({ filmId: filme.id, added: new Date().toISOString().slice(0, 10) });
    salvar(); fecharFolha(); telaQueroVer(); toast("Na fila. 🍿");
  });
}

function abrirFormLista() {
  abrirFolha(`
    <h2 style="margin-top:0">Nova lista</h2>
    <form id="form-lista">
      <label for="lista-nome">Nome *</label>
      <input id="lista-nome" required placeholder="terror asiático, para rever…" autocomplete="off">
      <div class="acoes"><button class="btn" type="submit">Criar lista</button></div>
    </form>`);
  $("#form-lista").addEventListener("submit", (ev) => {
    ev.preventDefault();
    estado.lists.push({ id: uid(), name: $("#lista-nome").value.trim(), items: [] });
    salvar(); fecharFolha(); telaListas(); toast("Lista criada.");
  });
}

function abrirFormItemLista(listaId) {
  abrirFolha(`
    <h2 style="margin-top:0">Adicionar filme à lista</h2>
    <form id="form-item">
      <label for="item-titulo">Título *</label><input id="item-titulo" required autocomplete="off">
      <label for="item-ano">Ano</label><input id="item-ano" type="number" min="1888" max="2100">
      <div class="acoes"><button class="btn" type="submit">Adicionar</button></div>
    </form>`);
  $("#form-item").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const filme = acharOuCriarFilme({ title: $("#item-titulo").value.trim(),
      year: $("#item-ano").value ? +$("#item-ano").value : null });
    const lista = estado.lists.find((l) => l.id === listaId);
    if (lista && !lista.items.includes(filme.id)) lista.items.push(filme.id);
    salvar(); fecharFolha(); telaListas(); toast("Filme na lista.");
  });
}

/* ---------- CSV ---------- */
function lerCSV(texto) {
  const linhas = [];
  let campo = "", linha = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++; }
        else aspas = false;
      } else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ",") { linha.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      linha.push(campo); campo = "";
      if (linha.some((v) => v !== "")) linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  if (campo !== "" || linha.length) { linha.push(campo); linhas.push(linha); }
  if (!linhas.length) return [];
  const cab = linhas[0].map((h) => h.trim());
  return linhas.slice(1).map((l) => {
    const o = {};
    cab.forEach((h, i) => { o[h] = (l[i] ?? "").trim(); });
    return o;
  });
}
function limparReview(texto) {
  return (texto || "")
    .replace(/<\/?blockquote>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
    .trim();
}
function baixar(nome, conteudo, tipo) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement("a");
  a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ---------- Importação ---------- */
function importarLinhasCSV(nomeArquivo, linhas) {
  const nome = nomeArquivo.toLowerCase();
  let criados = 0, atualizados = 0, ignorados = 0;
  const temReview = linhas.some((l) => l.Review);
  const ehDiario = nome.includes("diary") || nome.includes("reviews") || temReview;
  const ehWatchlist = nome.includes("watchlist");
  for (const l of linhas) {
    const titulo = l.Name || l.title || l.Título;
    if (!titulo) { ignorados++; continue; }
    const ano = l.Year ? parseInt(l.Year, 10) : null;
    const filme = acharOuCriarFilme({ title: titulo, year: ano,
      director: l.Director || "", genre: l.Genre || "", country: l.Country || "" });
    if (ehWatchlist) {
      if (!estado.watchlist.some((w) => w.filmId === filme.id)) {
        estado.watchlist.push({ filmId: filme.id, added: l.Date || null });
        criados++;
      } else ignorados++;
      continue;
    }
    const data = l["Watched Date"] || null;
    const nota = l.Rating ? parseFloat(l.Rating) : null;
    const review = limparReview(l.Review || "");
    let entrada = estado.entries.find((e) => e.filmId === filme.id &&
      (data ? e.date === data : !e.date));
    if (!entrada && review)
      entrada = estado.entries.find((e) => e.filmId === filme.id && !e.review);
    if (entrada) {
      let mudou = false;
      if (review && !entrada.review) { entrada.review = review; mudou = true; }
      if (nota && !entrada.rating) { entrada.rating = nota; mudou = true; }
      if (data && !entrada.date) { entrada.date = data; mudou = true; }
      if (l.Rewatch === "Yes" && !entrada.rewatch) { entrada.rewatch = true; mudou = true; }
      if (l.Tags && !entrada.tags) { entrada.tags = l.Tags; mudou = true; }
      mudou ? atualizados++ : ignorados++;
    } else if (ehDiario || nota || nome.includes("watched") || nome.includes("ratings")) {
      estado.entries.push({ id: uid(), filmId: filme.id, date: data,
        rating: nota, review, whereWatched: "", withWhom: "", mood: "",
        tags: l.Tags || "", rewatch: l.Rewatch === "Yes" });
      criados++;
    } else ignorados++;
  }
  return { criados, atualizados, ignorados };
}

function importarBackupJSON(obj) {
  if (!obj || obj.app !== "CineDiario" || !Array.isArray(obj.films))
    throw new Error("Arquivo não reconhecido como backup do CineDiario.");
  const mapa = new Map();
  for (const f of obj.films) {
    const local = acharOuCriarFilme(f);
    if (f.liked) local.liked = true;
    if (f.favorite) { local.favorite = true; local.favOrder = f.favOrder ?? local.favOrder; }
    mapa.set(f.id, local.id);
  }
  let criados = 0, atualizados = 0;
  for (const e of obj.entries || []) {
    const filmId = mapa.get(e.filmId);
    if (!filmId) continue;
    const existente = estado.entries.find((x) => x.filmId === filmId &&
      (e.date ? x.date === e.date : !x.date));
    if (existente) {
      if (e.review && !existente.review) { existente.review = e.review; atualizados++; }
      if (e.rating && !existente.rating) existente.rating = e.rating;
    } else {
      estado.entries.push({ ...e, id: uid(), filmId });
      criados++;
    }
  }
  for (const w of obj.watchlist || []) {
    const filmId = mapa.get(w.filmId);
    if (filmId && !estado.watchlist.some((x) => x.filmId === filmId))
      estado.watchlist.push({ filmId, added: w.added || null });
  }
  for (const l of obj.lists || []) {
    let local = estado.lists.find((x) => x.name === l.name);
    if (!local) { local = { id: uid(), name: l.name, items: [] }; estado.lists.push(local); }
    for (const item of l.items || []) {
      const filmId = mapa.get(item);
      if (filmId && !local.items.includes(filmId)) local.items.push(filmId);
    }
  }
  return { criados, atualizados };
}

async function processarArquivos(arquivos) {
  const relatorio = [];
  for (const arq of arquivos) {
    const texto = await arq.text();
    try {
      if (arq.name.toLowerCase().endsWith(".json")) {
        const r = importarBackupJSON(JSON.parse(texto));
        relatorio.push(`${arq.name}: backup importado (${r.criados} registros novos, ${r.atualizados} reviews completadas).`);
      } else {
        const r = importarLinhasCSV(arq.name, lerCSV(texto));
        relatorio.push(`${arq.name}: ${r.criados} novos, ${r.atualizados} atualizados, ${r.ignorados} já estavam.`);
      }
    } catch (err) {
      relatorio.push(`${arq.name}: não consegui importar (${err.message}).`);
    }
  }
  salvar();
  return relatorio;
}

/* ---------- Dados (importar/exportar) ---------- */
function abrirDados() {
  const s = estatisticas();
  abrirFolha(`
    <h2 style="margin-top:0">Meus dados</h2>
    <p class="suave">Tudo fica guardado <b>neste aparelho</b>. Nada sai daqui sem você exportar.
    Hoje: ${s.total} assistidos, ${s.reviews} reviews, ${estado.watchlist.length} em quero ver,
    ${estado.lists.length} listas.</p>
    <h3>Importar</h3>
    <p class="suave pequeno">Backup do CineDiario (.json) ou CSVs da exportação do Letterboxd
    (diary.csv, ratings.csv, watched.csv, watchlist.csv, reviews.csv). Pode selecionar vários de uma vez.
    Importar de novo não duplica.</p>
    <input type="file" id="arquivos-importar" accept=".csv,.json" multiple
      aria-label="Escolher arquivos para importar">
    <div id="relatorio-importacao" class="pequeno" style="margin-top:12px"></div>
    <h3>Exportar</h3>
    <div class="acoes">
      <button class="btn" type="button" id="exportar-json">Backup completo (.json)</button>
      <button class="btn-sec" type="button" id="exportar-csv">Diário (.csv)</button>
    </div>
    <h3>Busca de filmes (OMDb)</h3>
    <p class="suave pequeno">Com uma chave gratuita da OMDb, você busca o filme pelo nome ao
    registrar e o CineDiario preenche diretor, gênero, país e pôster sozinho.
    A chave fica <b>só neste aparelho</b> — não vai para o backup nem para a internet além das buscas.
    Pegue a sua em <b>omdbapi.com/apikey.aspx</b> (chega por e-mail; clique no link de ativação).</p>
    <label for="chave-omdb">Chave OMDb</label>
    <input id="chave-omdb" type="password" autocomplete="off" autocapitalize="off"
      spellcheck="false" placeholder="${lerChaveOMDb() ? "Chave salva neste aparelho" : "Cole sua chave aqui"}">
    <div class="acoes">
      <button class="btn" type="button" id="salvar-chave">Salvar chave</button>
      ${lerChaveOMDb() ? `<button class="btn-perigo" type="button" id="remover-chave">Remover</button>` : ""}
    </div>
    <p class="suave pequeno" id="status-chave">${lerChaveOMDb() ? "Busca ativada neste aparelho. ✓" : "Busca ainda não ativada."}</p>
    <h3>Capas dos filmes</h3>
    <p class="suave pequeno" id="status-capas"></p>
    <div class="acoes">
      <button class="btn-sec" type="button" id="buscar-capas">Buscar capas faltantes</button>
    </div>
    <p class="suave pequeno">Usa sua chave OMDb para preencher o pôster e os dados dos filmes já
    registrados, até 400 filmes por toque (a cota gratuita é de 1.000 buscas/dia). Filme que a
    OMDb não encontrar fica marcado e não trava a fila dos próximos.</p>
    <h3>Instalar no iPhone</h3>
    <p class="suave pequeno">No Safari: toque em <b>Compartilhar</b> → <b>Adicionar à Tela de Início</b>.
    O CineDiario vira um app de verdade, funciona offline e seus dados continuam no aparelho.</p>
    <div class="acoes"><button class="btn-sec" type="button" id="fechar-dados">Fechar</button></div>`);
  $("#fechar-dados").addEventListener("click", fecharFolha);
  $("#salvar-chave").addEventListener("click", () => {
    const valor = $("#chave-omdb").value.trim();
    if (!valor) { toast("Cole a chave primeiro."); return; }
    try { localStorage.setItem(CHAVE_OMDB, valor); } catch { toast("Não consegui salvar neste aparelho."); return; }
    $("#chave-omdb").value = "";
    $("#chave-omdb").placeholder = "Chave salva neste aparelho";
    $("#status-chave").textContent = "Busca ativada neste aparelho. ✓";
    toast("Chave salva só neste aparelho. 🔑");
  });
  const atualizarStatusCapas = (extra) => {
    const semCapa = estado.films.filter((f) => !f.poster).length;
    const comCapa = estado.films.length - semCapa;
    $("#status-capas").textContent =
      `${comCapa} filme(s) com capa · ${semCapa} sem capa.` + (extra ? " " + extra : "");
  };
  atualizarStatusCapas();
  $("#buscar-capas").addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    if (!lerChaveOMDb()) {
      toast("Cole sua chave OMDb acima primeiro. 🔑");
      $("#chave-omdb").focus();
      return;
    }
    const incompleto = (f) =>
      !f.poster || !f.director || !f.genre || !f.country || !f.runtime;
    let faltantes = estado.films.filter((f) => incompleto(f) && !f.omdbTentado);
    if (!faltantes.length) {
      const jaTentados = estado.films.filter((f) => incompleto(f) && f.omdbTentado);
      if (!jaTentados.length) { toast("Capas e dados já estão completos. 🎬"); return; }
      // Só restam os que a OMDb não achou: libera para tentar de novo
      // (vale se algum título foi corrigido desde a última busca).
      jaTentados.forEach((f) => { delete f.omdbTentado; });
      salvar();
      toast(`${jaTentados.length} filme(s) não encontrados antes foram liberados. Toque de novo para tentar outra vez.`);
      return;
    }
    faltantes = faltantes.slice(0, 400);
    btn.disabled = true;
    let achadas = 0, semResultado = 0, processados = 0, erro = null;
    const limpo = (v) => (v && v !== "N/A" ? v : "");
    const buscarUm = async (f) => {
      const params = { t: f.title, type: "movie" };
      if (f.year) params.y = String(f.year);
      const tentar = async (p) => {
        try { return await omdb(p); }
        catch (err) {
          // Erro da OMDb sobre este título (ex.: não encontrado) não pode
          // parar o lote; chave, cota e rede param, para tentar depois.
          if (["sem-chave", "chave-invalida", "cota", "offline", "rede"].includes(err.message))
            throw err;
          return null;
        }
      };
      let d = await tentar(params);
      if (!d || !d.Title) {
        // Ano ou tipo podem divergir (curta, série, ano de festival):
        // uma segunda chance só pelo título, antes de marcar como tentado.
        d = await tentar({ t: f.title });
      }
      f.omdbTentado = true;
      if (d && d.Response !== "False" &&
          (limpo(d.Poster) || limpo(d.Director) || limpo(d.Runtime))) {
        if (limpo(d.Poster)) f.poster = limpo(d.Poster);
        if (!f.imdbId && d.imdbID) f.imdbId = d.imdbID;
        if (!f.director && limpo(d.Director)) f.director = limpo(d.Director);
        if (!f.genre && limpo(d.Genre)) f.genre = limpo(d.Genre);
        if (!f.country && limpo(d.Country)) f.country = limpo(d.Country);
        if (!f.runtime && parseInt(d.Runtime, 10)) f.runtime = parseInt(d.Runtime, 10);
        achadas++;
      } else semResultado++;
    };
    try {
      let proximo = 0;
      const trabalhador = async () => {
        while (!erro && proximo < faltantes.length) {
          const f = faltantes[proximo++];
          await buscarUm(f);
          processados++;
          btn.textContent = `Buscando capas… ${processados}/${faltantes.length}`;
          if (processados % 50 === 0) salvar();
        }
      };
      await Promise.all([0, 1, 2, 3].map(async () => {
        try { await trabalhador(); } catch (err) { erro = erro || err; }
      }));
      if (erro) throw erro;
      salvar(); TELAS[abaAtual]();
      atualizarStatusCapas(`Neste lote: ${achadas} filme(s) completado(s), ${semResultado} sem resultado na OMDb (marcados, não travam a fila).`);
      toast(achadas ? `${achadas} filme(s) completado(s). 🎬` : "Nenhum filme encontrado neste lote.");
    } catch (err) {
      salvar(); TELAS[abaAtual]();
      atualizarStatusCapas(`Parou no meio: ${achadas} filme(s) completado(s) antes do erro. Toque de novo para continuar de onde parou.`);
      toast(mensagemErroOMDb(err));
    } finally {
      btn.disabled = false;
      btn.textContent = "Buscar capas faltantes";
    }
  });
  const btnRemoverChave = $("#remover-chave");
  if (btnRemoverChave) btnRemoverChave.addEventListener("click", () => {
    try { localStorage.removeItem(CHAVE_OMDB); } catch {}
    abrirDados();
    toast("Chave removida deste aparelho.");
  });
  $("#arquivos-importar").addEventListener("change", async (ev) => {
    const rel = $("#relatorio-importacao");
    rel.textContent = "Importando…";
    const linhas = await processarArquivos([...ev.target.files]);
    rel.innerHTML = linhas.map((l) => `<p>${esc(l)}</p>`).join("");
    TELAS[abaAtual]();
    toast("Importação concluída. 🎬");
  });
  $("#exportar-json").addEventListener("click", () => {
    baixar("cinediario-backup.json", JSON.stringify({
      app: "CineDiario", version: 1, exportedAt: new Date().toISOString(),
      films: estado.films, entries: estado.entries,
      watchlist: estado.watchlist, lists: estado.lists,
    }, null, 2), "application/json");
    toast("Backup baixado. Guarde bem. 💾");
  });
  $("#exportar-csv").addEventListener("click", () => {
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const linhas = [["Data", "Título", "Ano", "Diretor", "Gênero", "País", "Nota",
      "Review", "Onde", "Com quem", "Humor", "Reassistida", "Tags"].join(",")];
    [...estado.entries].sort((a, b) => (a.date || "").localeCompare(b.date || ""))
      .forEach((e) => {
        const f = filmePorId(e.filmId) || {};
        linhas.push([e.date || "", f.title || "", f.year || "", f.director || "",
          f.genre || "", f.country || "", e.rating || "", e.review || "",
          e.whereWatched || "", e.withWhom || "", e.mood || "",
          e.rewatch ? "Sim" : "", e.tags || ""].map(q).join(","));
      });
    baixar("cinediario-diario.csv", linhas.join("\n"), "text/csv");
    toast("Diário exportado.");
  });
}

/* ---------- Início ---------- */
document.querySelectorAll(".abas button").forEach((b) =>
  b.addEventListener("click", () => mostrarAba(b.dataset.aba)));
$("#fab").addEventListener("click", () => abrirFormRegistro(null, null));
$("#btn-dados").addEventListener("click", abrirDados);

(async () => {
  const salvo = await lerEstado();
  if (salvo && Array.isArray(salvo.films)) estado = salvo;
  if (!estado.films.length) { semearFavoritos(); salvar(); }
  mostrarAba("inicio");
  if ("serviceWorker" in navigator) {
    let recarregou = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (recarregou) return;
      recarregou = true;
      window.location.reload();
    });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
      .then((reg) => reg.update())
      .catch(() => {});
  }
})();
