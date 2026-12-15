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
      country: dados.country || "", liked: !!dados.liked,
      favorite: false, favOrder: null };
    estado.films.push(f);
  } else {
    if (dados.director && !f.director) f.director = dados.director;
    if (dados.genre && !f.genre) f.genre = dados.genre;
    if (dados.country && !f.country) f.country = dados.country;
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
function estatisticas() {
  const assistidos = new Set(estado.entries.map((e) => e.filmId));
  const avaliadas = estado.entries.filter((e) => e.rating);
  const filmesAvaliados = new Set(avaliadas.map((e) => e.filmId));
  const anoAtual = new Date().getFullYear();
  const nesteAno = new Set(estado.entries
    .filter((e) => e.date && +e.date.slice(0, 4) === anoAtual).map((e) => e.filmId));
  const media = avaliadas.length
    ? avaliadas.reduce((s, e) => s + e.rating, 0) / avaliadas.length : 0;
  const distribuicao = {};
  for (let n = 0.5; n <= 5; n += 0.5) distribuicao[n] = 0;
  avaliadas.forEach((e) => { distribuicao[e.rating] = (distribuicao[e.rating] || 0) + 1; });
  const contarPor = (fn) => {
    const mapa = new Map();
    assistidos.forEach((id) => {
      const v = fn(filmePorId(id) || {});
      if (v) mapa.set(v, (mapa.get(v) || 0) + 1);
    });
    return [...mapa.entries()].sort((a, b) => b[1] - a[1]);
  };
  const porMes = Array(12).fill(0);
  estado.entries.forEach((e) => {
    if (e.date && +e.date.slice(0, 4) === anoAtual) porMes[+e.date.slice(5, 7) - 1]++;
  });
  return {
    total: assistidos.size, avaliados: filmesAvaliados.size,
    registros: estado.entries.length,
    datados: estado.entries.filter((e) => e.date).length,
    nesteAno: nesteAno.size, media, distribuicao,
    generos: contarPor((f) => f.genre),
    diretores: contarPor((f) => f.director),
    paises: contarPor((f) => f.country),
    decadas: contarPor((f) => f.year ? Math.floor(f.year / 10) * 10 + "s" : "")
      .sort((a, b) => parseInt(a[0]) - parseInt(b[0])),
    porMes, anoAtual,
    curtidos: estado.films.filter((f) => f.liked).length,
    reviews: estado.entries.filter((e) => e.review).length,
  };
}

/* ---------- Telas ---------- */
function htmlRegistro(e) {
  const f = filmePorId(e.filmId) || { title: "?", year: "" };
  const meta = [fmtData(e.date), f.director, e.rewatch ? "reassistida" : "",
    f.liked ? "♥" : ""].filter(Boolean).join(" · ");
  return `<button class="registro" type="button" data-registro="${e.id}">
    <span class="mini">${esc(f.year || "")}</span>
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
      ${favoritos.map((f) => `<button class="capa" type="button" data-fav="${f.id}">
        <b>${esc(f.title)}</b><span>${esc(f.year || "")}</span></button>`).join("")}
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
        <span class="mini">${esc(f.year || "")}</span>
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
            <span class="mini">${i + 1}</span>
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

function barras(pares, limite) {
  const top = pares.slice(0, limite || 10);
  if (!top.length) return `<p class="suave pequeno">Sem dados ainda — importe o histórico ou preencha diretor/gênero/país ao registrar.</p>`;
  const max = Math.max(...top.map((p) => p[1]));
  return top.map(([rotulo, n]) => `
    <div class="barra-linha"><span>${esc(rotulo)}</span>
      <span class="barra"><i style="width:${Math.round(n / max * 100)}%"></i></span>
      <span class="suave">${n}</span></div>`).join("");
}

function telaNumeros() {
  const s = estatisticas();
  const meses = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  app.innerHTML = `
    <h2 style="margin-top:6px">Meus números</h2>
    <div class="grade-numeros">
      <div class="numero"><b>${s.total}</b><span>assistidos</span></div>
      <div class="numero"><b>${s.avaliados}</b><span>avaliados</span></div>
      <div class="numero"><b>${s.reviews}</b><span>reviews</span></div>
      <div class="numero"><b>${s.nesteAno}</b><span>em ${s.anoAtual}</span></div>
      <div class="numero"><b>${s.media ? s.media.toFixed(2).replace(".", ",") : "—"}</b><span>nota média</span></div>
      <div class="numero"><b>${s.curtidos}</b><span>curtidos ♥</span></div>
    </div>
    <h3>Distribuição de notas</h3>
    ${barras(Object.entries(s.distribuicao).reverse()
      .map(([n, c]) => [estrelas(+n), c]), 10)}
    <h3>Sessões por mês em ${s.anoAtual}</h3>
    ${barras(meses.map((m, i) => [m, s.porMes[i]]), 12)}
    <h3>Gêneros mais assistidos</h3>${barras(s.generos)}
    <h3>Diretores mais assistidos</h3>${barras(s.diretores)}
    <h3>Países</h3>${barras(s.paises)}
    <h3>Por década</h3>${barras(s.decadas, 14)}
    <p class="suave pequeno" style="margin-top:22px">Estatísticas completas e gratuitas,
    calculadas no seu aparelho a partir do seu diário.</p>`;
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
    <form id="form-registro">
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
    <form id="form-qv">
      <label for="qv-titulo">Título *</label><input id="qv-titulo" required autocomplete="off">
      <div class="duas">
        <div><label for="qv-ano">Ano</label><input id="qv-ano" type="number" min="1888" max="2100"></div>
        <div><label for="qv-diretor">Diretor(a)</label><input id="qv-diretor"></div>
      </div>
      <div class="acoes"><button class="btn" type="submit">Adicionar</button></div>
    </form>`);
  $("#form-qv").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const filme = acharOuCriarFilme({ title: $("#qv-titulo").value.trim(),
      year: $("#qv-ano").value ? +$("#qv-ano").value : null,
      director: $("#qv-diretor").value.trim() });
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
    <h3>Instalar no iPhone</h3>
    <p class="suave pequeno">No Safari: toque em <b>Compartilhar</b> → <b>Adicionar à Tela de Início</b>.
    O CineDiario vira um app de verdade, funciona offline e seus dados continuam no aparelho.</p>
    <div class="acoes"><button class="btn-sec" type="button" id="fechar-dados">Fechar</button></div>`);
  $("#fechar-dados").addEventListener("click", fecharFolha);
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
  if ("serviceWorker" in navigator)
    navigator.serviceWorker.register("sw.js").catch(() => {});
})();
