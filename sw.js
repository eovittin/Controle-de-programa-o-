// Deixa o site abrir sem internet depois da primeira visita.
//
// Com internet, cada arquivo vem do site (conferido com o servidor, nunca de
// uma cópia velha do navegador) e a cópia guardada é atualizada; sem
// internet, vale a cópia guardada. Assim uma versão nova vale na hora, e
// nunca se misturam arquivos de versões diferentes. Mudou a lista de
// arquivos? Acrescente aqui e suba a VERSAO (a mesma de js/util.js).

const VERSAO = "v28";
const ARQUIVOS = [
  "./", "index.html", "manifest.json", "logo.svg", "css/estilo.css", "img/fundo-menu.jpg", "img/fundo-guindastes.webp",
  "js/app.js", "js/armazem.js", "js/excel.js", "js/kmvazio.js", "js/precos.js", "js/tela-kmvazio.js", "js/caixas.js", "js/comum.js", "js/dados.js", "js/estado.js", "js/mobilizacoes.js",
  "js/planos.js", "js/rota.js", "js/malha-br.js", "js/malha-dados.js", "js/tela-planos.js", "js/bens.js", "js/mensal.js", "js/tela-mensal.js", "js/frotas.js", "js/tela-frotas.js", "js/horas.js", "js/tela-horas.js", "js/leitor-plano.js", "js/pdf.js", "js/letras.js", "js/fonte-cad.js", "js/tela-mobilizacoes.js", "js/telas.js", "js/transferir.js", "js/ui.js", "js/util.js",
];

self.addEventListener("install", e => {
  // "reload": direto do site, sem passar pela cópia do navegador
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS.map(a => new Request(a, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const velhas = (await caches.keys()).filter(n => n !== VERSAO);
    await Promise.all(velhas.map(n => caches.delete(n)));
    await self.clients.claim();
    // até a v21 a página abria com a cópia guardada, mesmo havendo uma nova:
    // quem vem de lá está com o código velho na tela, então recarrega uma vez
    if (velhas.some(n => /^v\d+$/.test(n) && Number(n.slice(1)) <= 21)) {
      for (const c of await self.clients.matchAll({ type: "window" })) c.navigate(c.url).catch(() => {});
    }
  })());
});

self.addEventListener("fetch", e => {
  const pedido = e.request;
  if (pedido.method !== "GET" || new URL(pedido.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSAO).then(async cache => {
    try {
      // "no-cache": o navegador confere com o site se mudou (rápido quando não mudou)
      const r = await fetch(pedido, { cache: "no-cache" });
      if (r.ok) cache.put(pedido, r.clone());
      return r;
    } catch {
      const guardada = await cache.match(pedido, { ignoreSearch: true });
      if (guardada) return guardada;
      throw new Error("sem internet e sem cópia guardada");
    }
  }));
});
