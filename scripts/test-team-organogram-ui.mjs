// Real /equipe UI with deterministic HTTP fixtures. Does not write to a database.
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "vite";
import JSZip from "jszip";
import { chooseSelectValue } from "./ui-select.mjs";
import { PDFDocument } from "pdf-lib";

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : "playwright");
const person = (id, name, level, areaKey, coordinationKey, label, status = "ativo") => ({
  id: String(id), employeeId: id, name, level, key: id, areaKey,
  coordinationKey, regionKey: level === 3 ? id : 0,
  label, areaLabel: areaKey === 1 ? "São Paulo" : "Sul",
  coordinationLabel: coordinationKey === 11 ? "Capital" : "Interior",
  startedAt: "2026-01-01", endedAt: null, version: 1, canManage: level < 5,
  situation: { status, registered: status !== "ativo", ...(status !== "ativo" ? {
    start: "2026-12-01", end: "2026-12-15", returnDate: "2026-12-16",
  } : {}) }, scheduled: [],
});
let items = [
  person(100, "Gabriela Santos", 5, 1, 0, "São Paulo"),
  person(200, "Ricardo Almeida", 4, 1, 11, "Capital"),
  person(201, "Mariana Costa", 4, 1, 12, "Interior"),
  person(300, "Ana Moura", 3, 1, 11, "Centro", "ferias"),
  person(301, "Pedro Souza", 3, 1, 11, "Jardins"),
  person(302, "Luiza Carvalho", 3, 1, 12, "Campinas", "afastado"),
  ...Array.from({ length: 13 }, (_, i) => person(400 + i, `Gerente ${i + 1}`, 3, 1, 12, `Região ${i + 1}`)),
];
items[3].superiors = [
  { level: 5, employeeId: 100, name: "Gabriela Santos", region: "São Paulo" },
  { level: 4, employeeId: 200, name: "Ricardo Almeida", region: "Capital" },
];
let browser, vite;
let networkMode = "ready";
const previewHierarchy = {
  area: { key: 51, region: "Sênior 01", name: "Gabriela Santos", employeeId: null },
  coordination: { key: 41, region: "Líder 01", name: "Ricardo Almeida", employeeId: null },
  commercial: { key: 31, region: "Comercial 001", name: "Ana Moura", employeeId: 300 },
};
try {
  await run();
} finally {
  await browser?.close();
  await vite?.close();
}

async function run() {
  vite = await createServer({
    server: { host: "127.0.0.1", port: 0, open: false },
    define: { "import.meta.env.VITE_API_BASE_URL": JSON.stringify("") },
  });
  await vite.listen();
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, executablePath: process.argv[3] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(20000);
  await page.addInitScript(() => {
    window.print = () => window.parent.postMessage({ type: "organogram-print-test", html: document.documentElement.outerHTML }, "*");
    window.addEventListener("message", (event) => {
      if (event.data?.type === "organogram-print-test") window.__organogramPrintedHtml = event.data.html;
    });
  });
  let seatWrites = 0;
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/sedes")) {
      if (route.request().method() === "PUT") {
        seatWrites++;
        const {changes} = route.request().postDataJSON();
        assert.deepEqual(changes.map(c => c.id).sort(), ["100","300"]);
        assert.ok(changes.every(c => c.previous === "28" && c.code === "300"));
        return route.fulfill({json:{updated:2}});
      }
      return route.fulfill({json:{seats:items.map(m=>({id:m.id,code:"28",name:"Bilac"})),
        agencies:[{code:"28",name:"Bilac"},{code:"300",name:"Iacri"}]}});
    }
    if (url.pathname.endsWith("/sede")) {
      const agencies = [{code:"28",name:"Bilac"}, {code:"300", name:"Iacri"}];
      if (route.request().method() === "PUT") {
        assert.deepEqual(route.request().postDataJSON(), {code:"300", previous:"28"});
        return route.fulfill({json:agencies[1]});
      }
      return route.fulfill({json:{seat:agencies[0], agencies:url.searchParams.get("agencias")==="1" ? agencies : []}});
    }
    const data = { date: "2026-12-02", generatedAt: "2026-12-02T12:00:00Z", items };
    if (url.pathname === "/api/auth/me")
      return route.fulfill({ json: { user: { funcional: "100", nome: "Gabriela Santos", email: null,
        role: "admin", isAdmin: true, scope: null } } });
    if (url.pathname === "/api/gestao-equipe") return route.fulfill({ json: data });
    if (url.pathname === "/api/gestao-equipe/administradores")
      return route.fulfill({json: {items:[{funcional:"100",nome:"Gabriela Santos",email:null}]}});
    if (url.pathname === "/api/gestao-equipe/exportacao") {
      const events = [
        [300,"ferias","2026-12-01","2026-12-15"], [301,"licenca","2026-11-20","2026-12-05"],
        [302,"afastado","2026-12-27",null], [302,"ativo","2027-01-03",null],
        [100,"ferias","2026-12-11","2026-12-23"], [200,"licenca","2026-12-14","2026-12-16"],
        [400,"afastado","2026-12-06","2026-12-09"], [401,"ferias","2026-12-19","2026-12-31"],
      ].map(([employeeId,status,start,end], i) => ({ employeeId,status,start,end,id:String(i),revision:1 }));
      return route.fulfill({ json: { ...data, events } });
    }
    if (url.pathname === "/api/gestao-equipe/organograma/previa-2027") {
      return route.fulfill({ json: { period: 202611, snapshot: "2026-12-06", storesAvailable: true,
        items: [{ code: "12", agencies: 1, pas: 1, stores: 1, hierarchy: previewHierarchy }] } });
    }
    if (url.pathname.startsWith("/api/gestao-equipe/organograma/previa-2027/51-41-31/")) {
      const kind = url.pathname.split("/").at(-1);
      return route.fulfill({ json: { preview2027: true, kind, total: 1, available: true, period: 202611, snapshot: "2026-12-06",
        items: [{ code: "100", name: "Unidade Centro", agencyCode: "12", agencyName: "Agência Sul",
          storeType: "Ilha", hierarchy: previewHierarchy }] } });
    }
    if (url.pathname === "/api/gestao-equipe/organograma/rede") {
      if (networkMode === "error") return route.fulfill({ status: 503, json: { message: "Rede indisponível" } });
      return route.fulfill({ json: { period: 202611, snapshot: "2026-12-06 00:00:00", storesAvailable: networkMode !== "missing",
        items: items.map((m) => ({ id: m.id, agencies: m.level === 5 ? 1985 : 12, pas: m.id === "301" ? 0 : 5,
          stores: networkMode === "missing" ? null : m.level === 5 ? 12500 : 123 })) } });
    }
    const networkList = url.pathname.match(/^\/api\/gestao-equipe\/organograma\/rede\/([^/]+)\/(AG|PA|BE)$/);
    if (networkList) {
      const [, memberId, kind] = networkList;
      const total = kind === "AG" ? 12 : kind === "PA" ? memberId === "301" ? 0 : 5 : 123;
      const prefix = kind === "AG" ? "Agência" : kind === "PA" ? "PA" : "Loja";
      return route.fulfill({ json: { kind, total, period: 202611, snapshot: "2026-12-06 00:00:00", available: true,
        items: Array.from({ length: total }, (_, index) => ({ code: String(index + 1), name: `${prefix} Centro ${index + 1}`,
          agencyCode: "1", agencyName: "Agência Principal", storeCounts: { total: 7, traditional: 5, island: 2 },
          storeType: kind === "BE" ? index % 2 ? "Ilha" : "Tradicional" : undefined, hierarchy: {
            area: { key: 1, region: "São Paulo", name: "Gabriela Santos", employeeId: 100 },
            coordination: { key: 11, region: "Capital", name: "Ricardo Almeida", employeeId: 200 },
            commercial: { key: 300, region: "Centro", name: "Ana Moura", employeeId: 300 },
          } })) } });
    }
    if (url.pathname.startsWith("/api/gestao-equipe/")) {
      const member = items.find((m) => m.id === url.pathname.split("/")[3]);
      if (member) return route.fulfill({ json: { date: data.date, member,
        profile: member.level === 5 ? {} : {
          email: "contato.equipe@example.test", mobilePhone: "(11) 0000-0123",
          employeeAddress: "Rua Exemplo, 101 - Jardim Modelo, São Paulo/SP - CEP 01000-001",
          admissionDate: "2015-04-23", departmentStartDate: "2022-08-01",
        },
        events: member.canManage ? [
          { id: "2", status: "ferias", start: "2027-07-05", end: "2027-07-19", returnDate: "2027-07-20",
            notes: "Segundo período de férias de 2027.", authorName: "Gabriela Santos", recordedAt: "2026-11-30T18:30:00Z" },
          { id: "1", status: "ferias", start: "2027-01-04", end: "2027-01-18", returnDate: "2027-01-19",
            notes: "Primeiro período de férias de 2027.", authorName: "Gabriela Santos", recordedAt: "2026-11-28T13:32:00Z" },
        ] : [],
      } });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto(`${origin}/equipe`);
  await page.getByRole("button", {name:"Expandir painel lateral"}).waitFor();
  const checkAccount = async target => {
    await page.locator(target).click();
    const adminPanel = page.getByRole("dialog", {name:"Administradores", exact:true});
    await adminPanel.getByText("Gabriela Santos", {exact:true}).waitFor();
    await adminPanel.getByRole("button", {name:"Minha jornada e agência sede"}).click();
    const account = page.getByRole("dialog");
    await account.getByRole("button", {name:"Alterar sede"}).waitFor();
    assert.match(await account.locator(".tm-person-card").innerText(), /Gabriela Santos/i);
    await page.keyboard.press("Escape");
    await account.waitFor({state:"hidden"});
  };
  await checkAccount(".tm-account .tm-avatar");
  if (process.argv[4] === "journey-only") {
    const journey = page.getByRole("dialog", { name: "Jornada do funcionário" });
    await page.getByLabel("Buscar funcionário, funcional ou região", { exact: true }).fill("Ana Moura");
    await page.getByRole("button", { name: "Acompanhar Ana Moura" }).click();
    await journey.getByText("23/04/2015", {exact:true}).waitFor();
    await journey.getByRole("button", { name: "Fechar", exact: true }).click();
    await page.getByRole("button", { name: "Organograma", exact: true }).click();
    await page.getByRole("button", { name: "Visão atual", pressed: false }).click();
    await page.getByRole("button", { name: /Abrir jornada de Ricardo Almeida/ }).first().click();
    await journey.getByText("28 · Bilac", {exact:true}).waitFor();
    for (const value of ["contato.equipe@example.test", "(11) 0000-0123", "23/04/2015", "01/08/2022", "Histórico de acompanhamento"]) {
      await journey.getByText(value, {exact:true}).waitFor();
    }
    await journey.getByText(/CEP 01000-001/).waitFor();
    assert.equal(await journey.locator(".tm-timeline li").count(), 2);
    for (const width of [1440, 820, 390, 320]) {
      await page.setViewportSize({width, height:width > 800 ? 800 : 740});
      await journey.screenshot({path:`tmp/jornada-equipe-${width}.png`, animations:"disabled"});
      assert.ok(await journey.evaluate(el => [el, ...el.querySelectorAll(".tm-journey-body, .tm-journey-profile, .tm-journey-records, .tm-timeline")].every(n => n.scrollWidth <= n.clientWidth + 1)));
      assert.ok(await journey.locator(".tm-timeline").evaluate(el => el.scrollHeight <= el.clientHeight + 1));
    }
    await page.setViewportSize({width:1280, height:800});
    await journey.getByRole("button", {name:"Alterar sede"}).click();
    await journey.getByLabel("Buscar agência sede").fill("iac");
    await journey.getByRole("button", {name:/300.*Iacri/}).click();
    await journey.getByRole("button", {name:"Salvar sede"}).click();
    await journey.getByText("300 · Iacri", {exact:true}).waitFor();
    await journey.getByRole("button", {name:"Excluir registro"}).first().click();
    await page.getByRole("button", {name:"Voltar", exact:true}).last().click();
    await journey.getByRole("button", {name:"Atualizar situação"}).click();
    await page.getByRole("dialog").getByRole("button", {name:"Cancelar"}).click();
    await journey.getByRole("button", {name:"Fechar",exact:true}).click();
    await page.getByRole("button", { name: /Abrir jornada de Gabriela Santos/ }).first().click();
    await journey.getByText("A jornada começa aqui").waitFor();
    assert.equal(await journey.locator(".tm-journey-contact dd").getByText("-", {exact:true}).count(), 3);
    assert.equal(await journey.getByRole("button", {name:"Atualizar situação"}).count(), 0);
    assert.deepEqual(errors, []);
    console.log("Jornada OK");
    return;
  }
  assert.equal(await page.locator(".tm-sidebar").evaluate(el => el.offsetWidth), 76);
  const checkSidebar = async (label) => {
    const trigger = page.getByRole("combobox", { name:label, exact:true });
    await trigger.waitFor();
    const position = () => page.evaluate(() => {
      const { x, y, width } = document.querySelector(".tm-sidebar").getBoundingClientRect();
      return { x, y, width, scroll: window.scrollY, header: document.querySelector(".tm-topbar").getBoundingClientRect().top };
    });
    const before = await position();
    await trigger.click();
    await page.getByRole("listbox").waitFor();
    assert.deepEqual(await position(), before, "opening " + label);
    await page.keyboard.press("Escape");
    await page.getByRole("listbox").waitFor({state:"hidden"});
    assert.deepEqual(await position(), before, "closing " + label);
  };
  await page.locator(".tm-table tbody tr").first().waitFor();
  const checkStickyHeader = async () => {
    for (const y of [420, 180, 0]) {
      await page.evaluate(top => window.scrollTo(0, top), y);
      assert.equal(await page.locator(".tm-topbar").evaluate(el => el.getBoundingClientRect().top), 0);
    }
  };
  await checkStickyHeader();
  await checkSidebar("Filtrar por situação");
  await page.evaluate(() => window.scrollTo(0, 280));
  assert.ok(await page.evaluate(() => window.scrollY > 0));
  await checkSidebar("Filtrar por cargo");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("button", {name:"Expandir painel lateral"}).click();
  await page.waitForFunction(() => document.querySelector(".tm-sidebar").offsetWidth === 250);
  await checkStickyHeader();
  await page.getByRole("button", {name:"Calendário",exact:true}).click();
  await page.locator(".tc-block").first().waitFor();
  assert.equal(await page.locator("button.tc-id").count(), items.length);
  assert.equal(await page.locator(".tc-block.ferias").count(), 3);
  await page.screenshot({path:"tmp/calendar-team.png"});
  const periodButton = page.locator(".tc-period");
  const picker = page.getByRole("dialog", {name:"Escolher período"});
  await periodButton.click();
  await picker.getByRole("button", {name:"Escolher ano, 2026"}).click();
  await picker.getByRole("button", {name:"2027", exact:true}).click();
  await picker.getByRole("button", {name:"Fevereiro"}).click();
  assert.equal(await periodButton.innerText(), "Fevereiro 2027");
  assert.equal(await page.locator(".tc-head .tc-track b").count(), 28);
  await page.getByRole("button", {name:"Hoje",exact:true}).click();
  const areaFilter = page.getByLabel("Região de gestão", {exact:true});
  const teamFilter = page.getByLabel("Região Comercial 3", {exact:true});
  await chooseSelectValue(page, areaFilter, "1");
  assert.equal(await page.locator("button.tc-id").count(), items.length);
  await chooseSelectValue(page, teamFilter, "1-11");
  assert.deepEqual(await page.locator(".tc-name strong").allTextContents(), ["Ana Moura","Pedro Souza","Ricardo Almeida"]);
  await page.getByRole("button", {name:"Meses",exact:true}).click();
  await page.locator(".tc-month").first().waitFor();
  await periodButton.click();
  await picker.getByRole("button", {name:"2027",exact:true}).click();
  assert.equal(await periodButton.innerText(), "2027");
  await page.getByRole("button", {name:"Hoje",exact:true}).click();
  assert.equal(await page.locator("button.tc-id").count(), 3);
  await chooseSelectValue(page, areaFilter, "all");
  assert.equal(await teamFilter.getAttribute("data-select-value"), "all");
  assert.equal(await page.locator("button.tc-id").count(), items.length);
  await page.screenshot({path:"tmp/calendar-year.png", animations:"disabled"});
  await page.getByLabel("Buscar no calendário").fill("Luiza");
  await checkAccount(".tm-account strong");
  await page.getByRole("button", {name:"Luiza Carvalho, Dezembro, 5 dias"}).click();
  await page.getByRole("button", {name:"Próximo mês"}).click();
  assert.equal(await page.locator(".tc-block").innerText(), "2");
  await page.getByRole("button",{name:"Recolher painel lateral"}).click();
  await page.waitForFunction(() => document.querySelector(".tm-sidebar").offsetWidth === 76);
  await chooseSelectValue(page, page.getByLabel("Nível do gerente"), "3");
  await chooseSelectValue(page, page.getByLabel("Ausências no período"), "ferias");
  await page.locator(".tc .tm-empty").waitFor();
  await page.getByRole("button",{name:"Expandir painel lateral"}).click();
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({width:1440,height:1080});
  await page.getByRole("button", { name: "Visão geral", exact: true }).click();
  await chooseSelectValue(page, page.getByLabel("Filtrar por situação", {exact:true}), "ferias");
  await chooseSelectValue(page, page.getByLabel("Filtrar por cargo", {exact:true}), "3");
  assert.equal(await page.locator(".tm-table tbody tr").count(), 1);
  await page.locator(".tm-clear").click();
  await page.getByRole("button",{name:"Gerenciar sedes"}).click();
  const batch = page.locator(".tm-batch");
  await batch.locator("tbody tr").first().waitFor();
  assert.equal(await batch.locator("tbody tr").count(),items.length);
  assert.deepEqual(await batch.locator("th").allTextContents(), ["Gerente","Sede atual","Nova sede"]);
  assert.equal(await batch.locator(".tm-batch-person small").first().innerText(), "Centro");
  assert.ok(await batch.locator("th:not(:first-child),td:last-child").evaluateAll(cells =>
    cells.every(cell => getComputedStyle(cell).textAlign === "center")));
  for (const name of ["Ana Moura","Gabriela Santos"]) {
    await batch.getByRole("button",{name:"Nova sede de "+name}).click();
    await page.locator(".tm-batch-picker input").fill("iac");
    await page.getByRole("option",{name:/Iacri/}).click();
  }
  assert.ok(await batch.locator("td:nth-child(2)").evaluateAll(cells =>
    cells.every(cell => getComputedStyle(cell).textAlign === "left")));
  assert.deepEqual(await batch.locator("tbody tr").first().locator(".tm-batch-agency").allTextContents(), ["28 - Bilac","300 - Iacri"]);
  await page.screenshot({path:"tmp/team-seats.png",animations:"disabled"});
  await batch.getByLabel("Filtrar gerentes e sedes").fill("Ana Moura");
  assert.equal(await batch.locator("tbody tr").count(),1);
  await batch.getByRole("button",{name:"Revisar alterações"}).click();
  assert.equal(await batch.locator("tbody tr").count(),2);
  assert.equal(seatWrites,0);
  await page.screenshot({path:"tmp/team-seats-review.png",animations:"disabled"});
  await batch.getByRole("button",{name:"Voltar à edição"}).click();
  await batch.getByRole("button",{name:"Revisar alterações"}).click();
  assert.equal(seatWrites,0);
  await batch.getByRole("button",{name:"Confirmar 2 alterações"}).click();
  await batch.waitFor({state:"hidden"});
  assert.equal(seatWrites,1);
  assert.equal(await page.getByRole("button", { name: "Minha equipe", exact: true }).count(), 0);
  await page.getByLabel("Buscar funcionário, funcional ou região", { exact: true }).fill("Ana Moura");
  assert.equal(await page.locator(".tm-table tbody tr").count(), 1);
  const tablePerson = page.locator(".tm-table tbody tr").first();
  assert.equal(await tablePerson.locator(".tm-person-button small").textContent(), "Centro");
  assert.equal(await page.getByRole("columnheader", { name: "Região", exact: true }).count(), 0);
  assert.equal(await tablePerson.locator(".tm-superior-row").count(), 2);
  assert.deepEqual(await tablePerson.locator(".tm-superior-row strong").allTextContents(), ["São Paulo", "Capital"]);
  assert.doesNotMatch(await tablePerson.locator(".tm-cell-superiors").innerText(), /Gabriela Santos|Ricardo Almeida/);
  await tablePerson.locator(".tm-superior-row").first().focus();
  await page.getByRole("tooltip").getByText("Ger. Gestão · São Paulo", { exact: true }).waitFor();
  await page.getByRole("tooltip").getByText("Gabriela Santos", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("tooltip").waitFor({ state: "hidden" });
  await page.getByLabel("Buscar funcionário, funcional ou região", { exact: true }).fill("");
  await mkdir("tmp", { recursive: true });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({ path: "tmp/team-overview-table-desktop.png", fullPage: false, animations: "disabled" });
  const managementRegions = page.getByRole("group", { name: "Regiões de gestão", exact: true });
  const managementRegion = managementRegions.getByRole("button", { name: /^São Paulo,/ });
  await managementRegion.click();
  assert.equal(await managementRegion.getAttribute("aria-pressed"), "true", "selected management card remains visible");
  const commercialRegions = page.getByRole("group", { name: "Regiões comerciais", exact: true });
  const capitalRegion = commercialRegions.getByRole("button", { name: /^Capital,/ });
  await capitalRegion.click();
  assert.equal(await managementRegion.getAttribute("aria-pressed"), "true", "management card stays selected when drilling down");
  assert.equal(await capitalRegion.getAttribute("aria-pressed"), "true", "selected commercial card remains visible");
  assert.equal(await commercialRegions.getByRole("button").count(), 2, "sibling regions stay available");
  assert.equal(await page.locator(".tm-count").textContent(), "3", "table follows selected commercial region");
  await page.screenshot({ path: "tmp/team-overview-region-hierarchy.png", fullPage: false, animations: "disabled" });
  const interiorRegion = commercialRegions.getByRole("button", { name: /^Interior,/ });
  await interiorRegion.click();
  assert.equal(await capitalRegion.getAttribute("aria-pressed"), "false");
  assert.equal(await interiorRegion.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator(".tm-count").textContent(), "15");
  await interiorRegion.click();
  assert.equal(await interiorRegion.getAttribute("aria-pressed"), "false", "clicking selected commercial region returns to management");
  assert.equal(await page.locator(".tm-count").textContent(), "19");
  await managementRegion.click();
  assert.equal(await managementRegion.getAttribute("aria-pressed"), "false");
  assert.equal(await commercialRegions.count(), 0, "returning to overview clears child regions");
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.getByLabel("Buscar funcionário, funcional ou região", { exact: true }).fill("Ana Moura");
  const views = page.getByRole("group", { name: "Visão da hierarquia" });
  const openOrganogram = async () => {
    await page.getByRole("button", { name: "Organograma", exact: true }).click();
    await views.getByRole("button", { name: "Prévia 2027", pressed: true }).waitFor();
  };
  const openCurrentOrganogram = async () => {
    await openOrganogram();
    await views.getByRole("button", { name: "Visão atual", pressed: false }).click();
    await views.getByRole("button", { name: "Visão atual", pressed: true }).waitFor();
  };
  await openOrganogram();
  await page.getByText("Rafael Terra", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  await openCurrentOrganogram();
  await page.getByRole("main", { name: "Organograma da equipe", exact: true }).waitFor();
  assert.equal(await page.locator('.tm-org[data-view="overview"]').count(), 1);
  assert.equal(await page.locator(".tm-org-person").count(), 3, "entry shows only management and commercial III cards");
  assert.equal(await page.locator(".tm-org-overview-level").count(), 2);
  assert.equal(await page.locator(".tm-org-person--regional").count(), 0, "supervisor trees are not expanded in the entry overview");
  assert.equal(await page.locator(".tm-org-zoom-value").innerText(), "100%", "overview starts at a readable scale");
  await mkdir("tmp", { recursive: true });
  await page.screenshot({ path: "tmp/team-organogram-overview-desktop.png", fullPage: true, animations: "disabled" });
  await page.getByRole("button", { name: "Abrir organograma de São Paulo", exact: true }).click();
  const managerBadges = page.locator(".tm-org-manager-count");
  assert.ok(await page.locator(".tm-org-back").evaluate(button => {
    const center = element => {
      const box = element.getBoundingClientRect();
      return box.top + box.height / 2;
    };
    return ["svg", "span"].every(tag => Math.abs(center(button.querySelector(tag)) - center(button)) < 1);
  }), "back arrow and label are vertically centered");
  assert.deepEqual(await managerBadges.allTextContents(), ["18", "2", "14"]);
  await managerBadges.first().hover();
  const breakdown = page.getByRole("tooltip").locator("tbody");
  const checkManagerFont = async () => {
    const font = await page.locator(".tm-org-person__name").first().evaluate(el => getComputedStyle(el).fontFamily);
    const cells = page.locator(".tm-org-manager-tooltip :is(th, td):visible");
    await cells.first().waitFor();
    assert.ok(await cells.evaluateAll((elements, expected) =>
      elements.length > 0 && elements.every(el => getComputedStyle(el).fontFamily === expected), font));
  };
  await breakdown.waitFor();
  await checkManagerFont();
  assert.deepEqual(await breakdown.locator("th, td").allTextContents(), ["Comercial 3", "2", "Comercial 1", "16"]);
  await views.getByRole("button", { name: "Visão atual", pressed: true }).click();
  await views.getByRole("button", { name: "Prévia 2027", pressed: false }).click();
  await views.getByRole("button", { name: "Prévia 2027", pressed: true }).waitFor();
  await page.getByText("Rafael Terra", { exact: true }).waitFor();
  assert.deepEqual(await managerBadges.allTextContents(), ["3", "2"]);
  for (const badge of await managerBadges.all()) {
    const aligned = await badge.evaluate(element => {
      const card = element.closest(".tm-org-person");
      const panel = card.querySelector(".tm-org-person__content").getBoundingClientRect();
      const circle = element.getBoundingClientRect();
      const digits = element.querySelector("span").getBoundingClientRect();
      const centered = Math.abs(digits.left + digits.width / 2 - circle.left - circle.width / 2) < 1
        && Math.abs(digits.top + digits.height / 2 - circle.top - circle.height / 2) < 1;
      return centered && Math.abs(circle.top + circle.height / 2 - panel.top - panel.height / 2) < 1
        && circle.left > panel.right && circle.right < card.getBoundingClientRect().right;
    });
    assert.ok(aligned, "manager count is centered inside the card and clear of the name");
  }
  await managerBadges.first().hover();
  await breakdown.filter({ hasText: "Gerente sênior" }).waitFor();
  await checkManagerFont();
  assert.deepEqual(await breakdown.locator("th, td").allTextContents(), ["Gerente sênior", "1", "Gerente líder", "1", "Gerente comercial", "1"]);
  await page.getByRole("button", { name: "Ocultar Rafael Terra Junqueira" }).click();
  assert.equal(await page.getByText("Rafael Terra", { exact: true }).count(), 0);
  assert.equal(await managerBadges.count(), 1);
  await page.getByRole("button", { name: "Mostrar Rafael Terra Junqueira" }).click();
  const roles = page.locator(".tm-org-role");
  assert.deepEqual(await roles.allTextContents(), ["Gerente Sênior"]);
  const previewDialog = page.getByRole("dialog", { name: "Jornada do funcionário" });
  const checkPreviewJourney = async (name, count, part) => {
    const card = page.getByRole("button", { name: `Abrir jornada de ${name}` });
    assert.equal(await card.getAttribute("aria-expanded"), null);
    await card.locator(part).click();
    await previewDialog.locator(".tm-person-card").getByText(name, { exact: true }).waitFor();
    await previewDialog.getByRole("button", { name: "Fechar", exact: true }).click();
    await previewDialog.waitFor({ state: "hidden" });
    assert.equal(await roles.count(), count, "opening the journey preserves the expanded branches");
  };
  await page.getByRole("button", { name: "Abrir jornada de Rafael Terra Junqueira" }).click();
  await previewDialog.getByText(/Jornada indisponível para Rafael Terra Junqueira/).waitFor();
  await page.keyboard.press("Escape");
  await previewDialog.waitFor({ state: "hidden" });
  await checkPreviewJourney("Gabriela Santos", 1, ".tm-org-person__name");
  assert.equal(await page.locator(".tm-org-person button button").count(), 0);
  await page.getByText("+ Líderes", { exact: true }).click();
  assert.deepEqual(await roles.allTextContents(), ["Gerente Sênior", "Gerente Líder"]);
  await checkPreviewJourney("Ricardo Almeida", 2, ".tm-org-avatar");
  await page.getByText("+ Comerciais", { exact: true }).click();
  assert.equal(await roles.count(), 3);
  await checkPreviewJourney("Ana Moura", 3, ".tm-org-person__content");
  await page.getByRole("button", { name: /^Recolher gerentes comerciais de/, expanded: true }).press("Enter");
  assert.equal(await roles.count(), 2);
  await page.getByRole("button", { name: /^Mostrar gerentes comerciais de/, expanded: false }).click();
  assert.equal(await page.getByRole("dialog").count(), 0);
  await page.getByRole("button", { name: "Recolher todos" }).click();
  assert.equal(await roles.count(), 1);
  await page.getByRole("button", { name: "Mostrar todos os comerciais" }).click();
  assert.deepEqual(await page.locator(".tm-org-role").allTextContents(), ["Gerente Sênior", "Gerente Líder", "Gerente Comercial"]);
  assert.equal(await page.locator(".tm-org-person__situation").count(), 0);
  const simulated = page.locator(".tm-org-person--regional");
  assert.equal(await simulated.locator(".tm-org-manager-count").count(), 0);
  assert.deepEqual(await managerBadges.allTextContents(), ["3", "2", "1"]);
  assert.match(await simulated.locator(".tm-org-person__name").innerText(), /Ana\s+Moura/i);
  assert.equal(await simulated.locator(".tm-org-person__period").textContent(), "Comercial 001");
  assert.deepEqual(await simulated.locator(".tm-org-network__value").allTextContents(), ["1", "1", "1"]);
  await page.screenshot({ path: "tmp/team-organogram-preview-2027.png", animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 720 });
  assert.ok(await views.evaluate(el => el.getBoundingClientRect().right <= el.parentElement.getBoundingClientRect().right
    && [...el.children].every(button => button.scrollWidth <= button.clientWidth)), "both views fit the mobile toolbar");
  await page.setViewportSize({ width: 1440, height: 1080 });
  for (const kind of ["PA", "BE"]) {
    await simulated.getByRole("button", { name: new RegExp("Ver " + kind + " de Ana Moura") }).click();
    await page.getByText("12 - Agência Sul", { exact: true }).waitFor();
    const table = await page.locator(".tm-network-table").innerText();
    assert.match(table, /Gabriela Santos/);
    assert.match(table, /Ricardo Almeida/);
    assert.match(table, /Ana Moura/);
    assert.match(table, /Comercial 001/);
    await page.keyboard.press("Escape");
    await page.locator(".tm-network-dialog").waitFor({ state: "hidden" });
  }
  await views.getByRole("button", { name: "Visão atual", pressed: false }).click();
  await views.getByRole("button", { name: "Visão atual", pressed: true }).waitFor();
  assert.equal(await page.locator(".tm-org-person").count(), items.length, "organogram is not limited to table pagination");
  assert.equal(await page.locator(".tm-sidebar, .tm-topbar, .tm-metrics, .tm-filters, .tm-hero, .tm-footnote, .tm-table-footer").count(), 0, "only the expanded organogram and back button are shown");
  assert.equal(await page.locator(".tm-org-person:visible").count(), items.length, "all branches are expanded");
  const bounds = await page.locator(".tm-org-screen").boundingBox();
  assert.equal(bounds.width, 1440);
  assert.equal(bounds.height, 1080);
  assert.equal(await page.locator(".tm-org-person").first().evaluate((e) => getComputedStyle(e).borderRadius), "999px");
  const ana = page.getByRole("button", { name: /^Abrir jornada de Ana Moura,/ });
  const anaCard = ana.locator("..");
  await anaCard.locator('.tm-org-network__badge--stores[aria-label*="123"]').waitFor();
  assert.deepEqual(await anaCard.locator(".tm-org-network__label").allTextContents(), ["AG", "PA", "BE"]);
  assert.deepEqual(await anaCard.locator(".tm-org-network__value").allTextContents(), ["12", "5", "123"]);
  assert.match(await anaCard.locator(".tm-org-network__badge--stores").getAttribute("title"), /11\/2026/);
  assert.match(await anaCard.locator(".tm-org-network__badge--agencies").getAttribute("title"), /06\/12\/2026/);
  const pedroCard = page.getByRole("button", { name: /^Abrir jornada de Pedro Souza,/ }).locator("..");
  assert.equal(await pedroCard.locator(".tm-org-network__badge--pas .tm-org-network__value").textContent(), "0");
  assert.equal(await page.locator("button button").count(), 0, "count buttons are siblings of the journey button");
  const networkDialog = page.getByRole("dialog");
  await page.getByRole("button", { name: /^Ver AG de Gabriela Santos:/ }).click();
  await networkDialog.getByRole("heading", { name: "Agências (12)", exact: true }).waitFor();
  for (const label of ["Ger. Gestão", "Ger. Comercial III", "Ger. Comercial"]) {
    assert.equal(await networkDialog.getByRole("columnheader", { name: label, exact: true }).count(), 1);
  }
  assert.equal(await networkDialog.locator(".tm-network-summary").count(), 1);
  assert.match(await networkDialog.locator("tbody tr").first().innerText(), /Gabriela Santos[\s\S]*Ricardo Almeida[\s\S]*Ana Moura/);
  await networkDialog.getByLabel("Buscar por código, nome ou agência", { exact: true }).fill("gabriela santos");
  assert.equal(await networkDialog.locator("tbody tr").count(), 12, "management search includes the agency's managers");
  await page.screenshot({ path: "tmp/team-network-management-portfolio.png", animations: "disabled" });
  await page.keyboard.press("Escape");
  await networkDialog.waitFor({ state: "hidden" });
  await anaCard.getByRole("button", { name: /^Ver AG de Ana Moura:/ }).click();
  await networkDialog.getByRole("heading", { name: "Agências (12)", exact: true }).waitFor();
  assert.equal(await networkDialog.locator("tbody tr").count(), 12);
  for (const label of ["Ger. Gestão", "Ger. Comercial III", "Ger. Comercial"]) {
    assert.equal(await networkDialog.getByRole("columnheader", { name: label, exact: true }).count(), 0, "commercial managers do not need the hierarchy columns");
  }
  assert.equal(await networkDialog.locator(".tm-network-summary").count(), 0);
  for (const label of ["Lojas ativas (Varejo)", "Tradicional", "Ilha"]) {
    assert.equal(await networkDialog.getByRole("columnheader", { name: label, exact: true }).count(), 1);
  }
  assert.deepEqual(await networkDialog.locator("tbody tr").first().locator(".tm-network-store-count").allTextContents(), ["7", "5", "2"]);
  await page.screenshot({ path: "tmp/team-organogram-network-agencies-redesign.png", fullPage: false, animations: "disabled" });
  assert.equal(Math.round((await networkDialog.boundingBox()).width), 1180, "portfolio modals use a consistent expanded desktop width");
  assert.equal(await networkDialog.getByRole("heading", { name: "Jornada do funcionário" }).count(), 0);
  await networkDialog.getByLabel("Buscar por código, nome ou agência", { exact: true }).fill("agencia centro 12");
  assert.equal(await networkDialog.locator("tbody tr").count(), 1, "search ignores accents");
  const agencyDownload = page.waitForEvent("download");
  await networkDialog.getByRole("button", { name: "Baixar Excel", exact: true }).click();
  const agencyExcel = await agencyDownload;
  assert.equal(agencyExcel.suggestedFilename(), "Carteira de Agências - Centro.xlsx");
  await agencyExcel.saveAs("tmp/team-network-agencies-filtered.xlsx");
  const ExcelJS = (await import("exceljs")).default;
  const agencyWorkbook = new ExcelJS.Workbook();
  await agencyWorkbook.xlsx.load(await readFile("tmp/team-network-agencies-filtered.xlsx"));
  assert.equal(agencyWorkbook.getWorksheet("Carteira").rowCount, 2, "Excel has only column headers and the filtered data");
  assert.equal(agencyWorkbook.getWorksheet("Carteira").getCell("A1").value, "Cod. AG");
  assert.equal(agencyWorkbook.getWorksheet("Carteira").getCell("A2").value, "12");
  assert.deepEqual(agencyWorkbook.getWorksheet("Carteira").getRow(1).values.slice(1), ["Cod. AG", "Nome", "Lojas ativas (Varejo)", "Tradicional", "Ilha"]);
  await page.keyboard.press("Escape");
  await networkDialog.waitFor({ state: "hidden" });
  assert.equal(await anaCard.getByRole("button", { name: /^Ver AG de Ana Moura:/ }).evaluate(e => e === document.activeElement), true, "closing restores focus to the count button");
  await anaCard.getByRole("button", { name: /^Ver PA de Ana Moura:/ }).click();
  await networkDialog.getByRole("heading", { name: "Postos de atendimento (5)", exact: true }).waitFor();
  assert.equal(await networkDialog.getByRole("columnheader", { name: "Agência vinculada" }).count(), 1);
  assert.match(await networkDialog.locator("tbody tr").first().innerText(), /Agência Principal/);
  assert.equal(await networkDialog.locator("tbody tr").first().locator(".tm-network-linked-agency").innerText(), "1 - Agência Principal");
  assert.equal(await networkDialog.locator(".tm-network-linked-code").count(), 0);
  await page.keyboard.press("Escape");
  await networkDialog.waitFor({ state: "hidden" });
  await anaCard.getByRole("button", { name: /^Ver BE de Ana Moura:/ }).click();
  await networkDialog.getByRole("heading", { name: "Bradesco Expresso (123)", exact: true }).waitFor();
  assert.equal(await networkDialog.locator("tbody tr").count(), 50);
  assert.equal(await networkDialog.getByRole("columnheader", { name: "Tipo de posto", exact: true }).count(), 1);
  await networkDialog.getByRole("button", { name: "Próxima", exact: true }).click();
  assert.equal(await networkDialog.locator("tbody tr").first().locator("td").first().textContent(), "51");
  await page.screenshot({ path: "tmp/team-organogram-network-modal.png", fullPage: false });
  const storeDownload = page.waitForEvent("download");
  await networkDialog.getByRole("button", { name: "Baixar Excel", exact: true }).click();
  const storeExcel = await storeDownload;
  assert.equal(storeExcel.suggestedFilename(), "Carteira de BEs - Centro.xlsx");
  await storeExcel.saveAs("tmp/team-network-stores-all-pages.xlsx");
  const storesWorkbook = new ExcelJS.Workbook();
  await storesWorkbook.xlsx.load(await readFile("tmp/team-network-stores-all-pages.xlsx"));
  assert.equal(storesWorkbook.getWorksheet("Carteira").rowCount, 124, "Excel includes all 123 records, not just page 2");
  assert.equal(storesWorkbook.getWorksheet("Carteira").getCell("A124").value, "123");
  await networkDialog.getByLabel("Buscar por código, nome ou agência", { exact: true }).fill("Loja Centro 123");
  assert.equal(await networkDialog.locator("tbody tr").count(), 1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "tmp/team-organogram-network-modal-mobile.png", fullPage: false, animations: "disabled" });
  const modalBounds = await networkDialog.boundingBox();
  assert.ok(modalBounds.x >= 0 && modalBounds.x + modalBounds.width <= 390, `modal fits a mobile viewport: ${JSON.stringify(modalBounds)}`);
  await page.keyboard.press("Escape");
  await networkDialog.waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 1440, height: 1080 });
  await pedroCard.getByRole("button", { name: /^Ver PA de Pedro Souza:/ }).focus();
  await page.keyboard.press("Enter");
  await networkDialog.getByText("Nenhum registro neste vínculo.", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await networkDialog.waitFor({ state: "hidden" });
  const networkSpacing = await page.locator(".tm-org-person").evaluateAll((cards) => cards.map((card) => {
    const status = card.querySelector(".tm-org-status").getBoundingClientRect();
    const badges = card.querySelector(".tm-org-network").getBoundingClientRect();
    const bounds = card.getBoundingClientRect();
    return badges.left > status.right && badges.right <= bounds.right && badges.bottom <= bounds.bottom + 1;
  }));
  assert.ok(networkSpacing.every(Boolean), "the three circles fit to the right of status, inside every card");
  assert.equal(await ana.locator(".tm-org-role").textContent(), "Centro");
  const cardShape = await ana.evaluate((e) => {
    const avatar = e.querySelector(".tm-org-avatar").getBoundingClientRect();
    const content = e.querySelector(".tm-org-person__content").getBoundingClientRect();
    return { avatarTop: avatar.top, avatarBottom: avatar.bottom, barTop: content.top, barBottom: content.bottom };
  });
  assert.ok(cardShape.avatarTop < cardShape.barTop && cardShape.avatarBottom > cardShape.barBottom, "avatar protrudes above and below the compressed white capsule");
  assert.match(await ana.innerText(), /Férias/);
  assert.match(await ana.innerText(), /16\/12\/2026/);
  const interior = page.getByRole("list", { name: "Gerentes comerciais de Interior", exact: true });
  assert.equal(await interior.locator(":scope > .tm-org-report-column").count(), 4);
  assert.deepEqual(await interior.locator(".tm-org-report-stack").evaluateAll((columns) => columns.map((column) => column.children.length)), [4, 4, 3, 3]);
  await page.waitForFunction(() => {
    const canvas = document.querySelector(".tm-org-canvas").getBoundingClientRect();
    return canvas.left >= 0 && canvas.right <= innerWidth && canvas.bottom <= innerHeight;
  });
  await mkdir("tmp", { recursive: true });
  await page.screenshot({ path: "tmp/team-organogram-desktop.png", fullPage: true });
  await page.getByRole("button", { name: "Ocultar situações", exact: true }).click();
  assert.equal(await page.locator(".tm-org-person__meta").count(), 0);
  assert.equal(await page.locator(".tm-org-network__badge").count(), items.length * 3, "network counts remain visible when situations are hidden");
  assert.equal(await page.locator(".tm-org-person").count(), items.length);
  assert.doesNotMatch(await ana.getAttribute("aria-label"), /Férias/);
  await page.screenshot({ path: "tmp/team-organogram-grid-hidden-status.png", fullPage: true });
  await page.getByRole("button", { name: "Fundo branco", exact: true }).click();
  assert.equal(await viewportBackground(page), "none");
  assert.equal(await page.evaluate(() => localStorage.getItem("team-organogram-background")), "white");
  await page.getByRole("button", { name: "Exportar / imprimir", exact: true }).click();
  const exportDialog = page.getByRole("dialog");
  await exportDialog.getByRole("img", { name: "Prévia da página do organograma" }).waitFor();
  assert.equal(await exportDialog.getByText(/3508 × 2480 pixels/).count(), 1);
  const jpegDownload = page.waitForEvent("download");
  await exportDialog.getByRole("button", { name: "Baixar JPEG", exact: true }).click();
  const jpeg = await jpegDownload;
  assert.equal(jpeg.suggestedFilename(), "Organograma - São Paulo.jpg");
  await jpeg.saveAs("tmp/team-organogram-export-a4.jpg");
  await chooseSelectValue(page, exportDialog.getByLabel("Formato de exportação"), "pdf");
  const a4PdfDownload = page.waitForEvent("download");
  const filenameInput = exportDialog.getByRole("textbox", { name: "Nome do arquivo" });
  await filenameInput.fill("Equipe_Nordeste 1 / Dezembro.pdf");
  await exportDialog.getByRole("button", { name: "Baixar PDF", exact: true }).click();
  const a4Pdf = await a4PdfDownload;
  assert.equal(a4Pdf.suggestedFilename(), "Equipe Nordeste 1 Dezembro.pdf");
  await a4Pdf.saveAs("tmp/team-organogram-export-a4.pdf");
  await verifyPdf("tmp/team-organogram-export-a4.pdf", 297, 210);
  await chooseSelectValue(page, exportDialog.getByLabel("Formato de exportação"), "pptx");
  const pptDownload = page.waitForEvent("download");
  await exportDialog.getByRole("button", { name: "Baixar PowerPoint", exact: true }).click();
  const ppt = await pptDownload;
  assert.equal(ppt.suggestedFilename(), "Equipe Nordeste 1 Dezembro.pptx");
  const pptZip = await JSZip.loadAsync(await readFile(await ppt.path()));
  const slideSize = /<p:sldSz cx="12192000" cy="6858000"\/>/;
  assert.match(await pptZip.file("ppt/presentation.xml").async("string"), slideSize);
  const slideXml = await pptZip.file("ppt/slides/slide1.xml").async("string");
  for (const [, x, y, width, height] of slideXml.matchAll(/<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/g)) {
    assert.ok(Number(x) + Number(width) <= 12192000 && Number(y) + Number(height) <= 6858000, "shape fits within the slide");
  }
  assert.ok((slideXml.match(/<p:sp>/g) || []).length > 100, "PowerPoint contains individually editable shapes");
  assert.match(slideXml, /<a:t[^>]*>MOURA<\/a:t>/);
  assert.match(slideXml, /<a:custGeom>/, "red rings are editable native paths");
  assert.doesNotMatch(slideXml, /<p:pic>|Férias|Retorno:/, "hidden states stay hidden and chart is not a flat image");
  await chooseSelectValue(page, exportDialog.getByLabel("Tamanho do papel"), "A3");
  await chooseSelectValue(page, exportDialog.getByLabel("Orientação da página"), "portrait");
  const a3Download = page.waitForEvent("download");
  await exportDialog.getByRole("button", { name: "Baixar PowerPoint", exact: true }).click();
  const a3Zip = await JSZip.loadAsync(await readFile(await (await a3Download).path()));
  assert.match(await a3Zip.file("ppt/presentation.xml").async("string"), slideSize);
  assert.equal(await a3Zip.file("ppt/slides/slide1.xml").async("string"), slideXml);
  await chooseSelectValue(page, exportDialog.getByLabel("Formato de exportação"), "jpeg");
  const a3Jpeg = page.waitForEvent("download");
  await exportDialog.getByRole("button", { name: "Baixar JPEG", exact: true }).click();
  const customJpeg = await a3Jpeg;
  assert.equal(customJpeg.suggestedFilename(), "Equipe Nordeste 1 Dezembro.jpg");
  await customJpeg.saveAs("tmp/team-organogram-export-a3.jpg");
  await chooseSelectValue(page, exportDialog.getByLabel("Formato de exportação"), "pdf");
  await filenameInput.fill("");
  const a3PdfDownload = page.waitForEvent("download");
  await exportDialog.getByRole("button", { name: "Baixar PDF", exact: true }).click();
  const a3Pdf = await a3PdfDownload;
  assert.equal(a3Pdf.suggestedFilename(), "Organograma - São Paulo.pdf");
  await a3Pdf.saveAs("tmp/team-organogram-export-a3.pdf");
  await verifyPdf("tmp/team-organogram-export-a3.pdf", 297, 420);
  await exportDialog.getByRole("button", { name: "Imprimir", exact: true }).click();
  await page.waitForFunction(() => Boolean(window.__organogramPrintedHtml));
  const printHtml = await page.evaluate(() => window.__organogramPrintedHtml);
  assert.match(printHtml, /size:297mm 420mm/);
  assert.doesNotMatch(printHtml, /Ocultar situações|Exportar \/ imprimir/);
  await writeFile("tmp/team-organogram-print-a3.html.txt", printHtml);
  const printPage = await browser.newPage();
  await printPage.setContent(printHtml);
  await printPage.locator("img").evaluate((img) => img.decode());
  await printPage.pdf({ path: "tmp/team-organogram-print-a3.pdf", preferCSSPageSize: true, printBackground: true });
  await printPage.close();
  await exportDialog.press("Escape");
  await exportDialog.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Fundo pontilhado", exact: true }).click();
  assert.match(await viewportBackground(page), /radial-gradient/);
  await page.getByRole("button", { name: "Mostrar situações", exact: true }).click();
  assert.match(await ana.innerText(), /16\/12\/2026/);
  const zoomLabel = page.locator(".tm-org-zoom-value");
  await zoomLabel.click();
  assert.equal(await zoomLabel.innerText(), "100%");
  await page.getByRole("button", { name: "Aumentar zoom", exact: true }).click();
  assert.equal(await zoomLabel.innerText(), "110%");
  await page.getByRole("button", { name: "Diminuir zoom", exact: true }).click();
  assert.equal(await zoomLabel.innerText(), "100%");
  await page.mouse.move(600, 90);
  await page.mouse.wheel(0, 160);
  await page.waitForFunction(() => parseInt(document.querySelector(".tm-org-zoom-value").textContent) < 100);
  await zoomLabel.click();
  const viewport = page.locator(".tm-org-viewport");
  await viewport.evaluate((e) => { e.scrollLeft = 0; e.scrollTop = 0; });
  await page.mouse.move(650, 90);
  await page.mouse.down();
  await page.mouse.move(350, 70, { steps: 8 });
  await page.mouse.up();
  const pan = await viewport.evaluate((e) => ({ x: e.scrollLeft, y: e.scrollTop }));
  assert.ok(pan.x >= 290 && pan.y >= 15, `background drag moves both axes: ${JSON.stringify(pan)}`);
  assert.equal(await page.getByRole("dialog").count(), 0, "dragging the background does not open a person");
  await page.getByRole("button", { name: "Ajustar à tela", exact: true }).click();
  assert.ok(parseInt(await zoomLabel.innerText()) < 100);
  await ana.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("heading", { name: "Jornada do funcionário", exact: true }).waitFor();
  await dialog.getByRole("button", {name:"Alterar sede"}).click();
  await dialog.getByLabel("Buscar agência sede").fill("iac");
  await dialog.getByRole("button", {name:/300.*Iacri/}).click();
  await dialog.getByRole("button", {name:"Salvar sede"}).click();
  await dialog.getByText("300 · Iacri", {exact:true}).waitFor();
  await dialog.getByRole("button", { name: "Atualizar situação", exact: true }).click();
  await dialog.getByRole("heading", { name: "Atualizar situação", exact: true }).waitFor();
  await chooseSelectValue(page, dialog.getByRole("combobox", {name:"Situação"}), "licenca");
  assert.equal(await dialog.getByRole("combobox", {name:"Situação"}).getAttribute("data-select-value"), "licenca");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  assert.equal(await page.locator('.tm-org[data-view="overview"]').count(), 1);
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: "Visão geral", exact: true }).getAttribute("aria-current"), "page");
  assert.equal(await page.getByLabel("Buscar funcionário, funcional ou região", { exact: true }).inputValue(), "Ana Moura");
  assert.equal(await page.locator(".tm-table tbody tr").count(), 1, "return restores previous view and filters");
  await openCurrentOrganogram();
  await page.getByRole("button", { name: "Abrir organograma de São Paulo", exact: true }).click();
  await page.locator(".tm-org-person").first().waitFor();
  await page.screenshot({ path: "tmp/team-organogram-fullscreen-desktop.png", fullPage: true });
  await page.getByRole("button", { name: "Exportar / imprimir", exact: true }).click();
  await page.getByRole("dialog").getByRole("img", { name: "Prévia da página do organograma" }).waitFor();
  await chooseSelectValue(page, page.getByRole("dialog").getByLabel("Formato de exportação"), "pptx");
  await page.screenshot({ path: "tmp/team-organogram-export-dialog.png", fullPage: true, animations: "disabled" });
  const patternedPpt = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: "Baixar PowerPoint", exact: true }).click();
  await (await patternedPpt).saveAs("tmp/team-organogram-export-pattern.pptx");
  const patternedZip = await JSZip.loadAsync(await readFile("tmp/team-organogram-export-pattern.pptx"));
  assert.ok(patternedZip.file("ppt/media/organogram-background.png"), "pattern is preserved behind editable shapes");
  const scene = await page.evaluate(async () => {
    const { captureOrganogramScene, organogramSvg } = await import("/src/lib/teamOrganogramScene.ts");
    const scene = await captureOrganogramScene(document.querySelector(".tm-org-canvas"), "pattern");
    return { scene, svg: organogramSvg(scene) };
  });
  await writeFile("tmp/team-organogram-export-scene.json", JSON.stringify(scene.scene));
  await writeFile("tmp/team-organogram-export-scene.svg", scene.svg);
  assert.equal(scene.scene.elements.filter((e) => e.kind === "text" && ["AG", "PA", "BE"].includes(e.text)).length, items.length * 3,
    "network labels and counts are included in the editable export scene");
  await page.keyboard.press("Escape");
  await page.locator(".tm-org-person").first().screenshot({ path: "tmp/team-organogram-rounded-card.png" });
  await anaCard.screenshot({ path: "tmp/team-organogram-supervisor-card.png" });
  items = [
    person(100, "Gabriela Santos", 5, 1, 0, "São Paulo"),
    person(200, "Ricardo Almeida", 4, 1, 11, "Capital"),
    person(201, "Mariana Costa", 4, 1, 12, "Interior"),
    person(300, "Ana Moura", 3, 1, 11, "Centro"),
    person(301, "Pedro Souza", 3, 1, 12, "Campinas"),
    person(600, "Renata Silva", 5, 2, 0, "Sul"),
    { ...person(700, "Paulo Martins", 4, 2, 21, "Porto Alegre"), coordinationLabel: "Porto Alegre" },
    { ...person(701, "Camila Oliveira", 4, 2, 22, "Curitiba"), coordinationLabel: "Curitiba" },
    { ...person(800, "Tiago Alves", 3, 2, 21, "Canoas"), coordinationLabel: "Porto Alegre" },
    { ...person(801, "Bia Souza", 3, 2, 22, "Batel"), coordinationLabel: "Curitiba" },
  ];
  await page.reload();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openCurrentOrganogram();
  assert.equal(await page.locator(".tm-org-person").count(), 6);
  assert.equal(await page.locator(".tm-org-person--regional").count(), 0);
  assert.equal(await page.locator(".tm-org-zoom-value").innerText(), "100%");
  const links = await page.locator(".tm-org-overview-area--linked").evaluateAll((areas) => areas.map((area) => {
    const group = document.querySelector(`.tm-org-overview-coordination-group[data-area-key="${area.dataset.areaKey}"]`);
    const root = area.getBoundingClientRect(), children = group.getBoundingClientRect();
    const stem = getComputedStyle(area, "::after"), rail = getComputedStyle(group, "::before");
    return { centerGap: Math.abs(root.left + root.width / 2 - children.left - children.width / 2),
      joinGap: Math.abs(root.bottom + parseFloat(stem.height) - children.top - parseFloat(rail.top)),
      childStems: Array.from(group.children).every((tile) => getComputedStyle(tile, "::before").content !== "none") };
  }));
  assert.ok(links.every((link) => link.centerGap < 1 && link.joinGap < 1 && link.childStems), `overview links connect each management only to its commercial IIIs: ${JSON.stringify(links)}`);
  await page.screenshot({ path: "tmp/team-organogram-drill-overview.png", fullPage: true, animations: "disabled" });
  await page.getByRole("button", { name: "Abrir organograma de Sul", exact: true }).click();
  assert.equal(await page.locator(".tm-org-person").count(), 5);
  assert.equal(await page.getByRole("button", { name: /^Abrir jornada de Gabriela Santos,/ }).count(), 0);
  await page.getByRole("button", { name: "Abrir organograma de Porto Alegre, Sul", exact: true }).click();
  assert.equal(await page.locator(".tm-org-person").count(), 3);
  assert.equal(await page.getByRole("button", { name: /^Abrir jornada de Camila Oliveira,/ }).count(), 0);
  await page.screenshot({ path: "tmp/team-organogram-drill-region.png", fullPage: true, animations: "disabled" });
  await page.getByRole("button", { name: "Exportar / imprimir", exact: true }).click();
  await page.getByRole("dialog").getByRole("img", { name: "Prévia da página do organograma" }).waitFor();
  await chooseSelectValue(page, page.getByRole("dialog").getByLabel("Formato de exportação"), "pptx");
  const scopedDownload = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: "Baixar PowerPoint", exact: true }).click();
  const scopedPpt = await scopedDownload;
  assert.equal(scopedPpt.suggestedFilename(), "Organograma - Sul - Porto Alegre.pptx");
  await scopedPpt.saveAs("tmp/team-organogram-export-selected-region.pptx");
  const scopedZip = await JSZip.loadAsync(await readFile("tmp/team-organogram-export-selected-region.pptx"));
  const scopedSlide = await scopedZip.file("ppt/slides/slide1.xml").async("string");
  assert.match(scopedSlide, /TIAGO/);
  assert.doesNotMatch(scopedSlide, /GABRIELA|CAMILA|BIA/);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Abrir jornada de Tiago Alves,/ }).click();
  await page.getByRole("dialog").getByRole("heading", { name: "Jornada do funcionário", exact: true }).waitFor();
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal(await page.locator(".tm-org-person").count(), 3, "person click opens journey without changing region");
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  assert.equal(await page.locator(".tm-org-person").count(), 5);
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  assert.equal(await page.locator('.tm-org[data-view="overview"]').count(), 1);
  await page.getByRole("button", { name: "Abrir organograma de Capital, São Paulo", exact: true }).click();
  assert.equal(await page.locator(".tm-org-person").count(), 3, "a commercial III can be opened directly from the overview");
  assert.equal(await page.getByRole("button", { name: /^Abrir jornada de Tiago Alves,/ }).count(), 0);
  await page.getByRole("button", { name: "Exportar / imprimir", exact: true }).click();
  assert.equal(await page.getByRole("textbox", { name: "Nome do arquivo" }).inputValue(), "Organograma - São Paulo - Capital");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  assert.equal(await page.locator('.tm-org[data-view="overview"]').count(), 1);
  await page.setViewportSize({ width: 1440, height: 1080 });
  items = [
    person(100, "Gabriela Santos", 5, 1, 0, "São Paulo"),
    person(200, "Ricardo Almeida", 4, 1, 11, "Capital"),
    person(501, "Maria Aparecida de Albuquerque Vasconcelos", 3, 1, 11, "São José do Rio Preto e Região Metropolitana"),
    person(502, "João Henrique de Oliveira Santos", 3, 1, 11, "Vale do Paraíba e Litoral Norte"),
  ];
  await page.reload();
  await openCurrentOrganogram();
  await page.getByRole("button", { name: "Abrir organograma de São Paulo", exact: true }).click();
  await page.locator(".tm-org-person").first().waitFor();
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 1080 });
    await page.waitForFunction(() => {
      const canvas = document.querySelector(".tm-org-canvas").getBoundingClientRect();
      return canvas.left >= 0 && canvas.right <= innerWidth;
    });
    const spacing = await page.locator(".tm-org-person").evaluateAll((cards) => cards.map((card) => {
      const content = card.querySelector(".tm-org-person__content").getBoundingClientRect();
      const badge = card.querySelector(".tm-org-role").getBoundingClientRect();
      const avatar = card.querySelector(".tm-org-avatar").getBoundingClientRect();
      const scale = card.getBoundingClientRect().width / card.offsetWidth;
      return { bottom: (content.bottom - badge.bottom) / scale, right: (card.getBoundingClientRect().right - badge.right) / scale,
        above: avatar.top < content.top, below: avatar.bottom > content.bottom,
        cardWidth: card.offsetWidth, avatarWidth: avatar.width / scale, barHeight: content.height / scale };
    }));
    assert.ok(spacing.every((s) => s.bottom >= 11.5 && s.right >= 31.5 && s.above && s.below), `badges retain inner spacing with long names at ${width}: ${JSON.stringify(spacing)}`);
    assert.ok(spacing.every((s) => s.cardWidth === 340 && Math.abs(s.avatarWidth - 128) < 0.1 && Math.abs(s.barHeight - 92) < 0.1), "long labels reduce text while preserving the original card, avatar and capsule sizes");
    await page.screenshot({ path: `tmp/team-organogram-long-labels-${width}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 1080 });
  items = [person(500, "Pessoa sem superior disponível", 3, 1, 11, "Centro", "licenca")];
  items[0].situation.end = null;
  items[0].situation.returnDate = null;
  await page.reload();
  await openCurrentOrganogram();
  await page.getByRole("button", { name: "Abrir organograma de São Paulo", exact: true }).click();
  await page.locator(".tm-org-person").waitFor();
  assert.equal(await page.locator(".tm-org-placeholder").count(), 2);
  assert.match(await page.locator(".tm-org-person").innerText(), /Período indeterminado/);
  assert.match(await page.locator(".tm-org-person").innerText(), /Retorno: a definir/);
  networkMode = "missing";
  await page.reload();
  await openCurrentOrganogram();
  await page.getByRole("button", { name: "Abrir organograma de São Paulo", exact: true }).click();
  await page.locator('.tm-org-network__badge--stores[aria-label*="indisponível"]').waitFor();
  assert.equal(await page.locator(".tm-org-network__badge--stores .tm-org-network__value").textContent(), "—", "missing monthly data is not presented as zero");
  networkMode = "error";
  await page.reload();
  await openCurrentOrganogram();
  await page.getByRole("button", { name: "Ocultar carteira", exact: true }).click();
  networkMode = "ready";
  await page.getByRole("button", { name: "Mostrar carteira", exact: true }).click();
  await page.getByRole("button", { name: "Abrir organograma de São Paulo", exact: true }).click();
  await page.locator('.tm-org-network__badge--agencies[aria-label*="12"]').waitFor();
  items = [];
  await page.reload();
  await openCurrentOrganogram();
  await page.getByText("Nenhum funcionário vinculado nesta hierarquia.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  await page.getByRole("button", { name: "Organograma", exact: true }).waitFor();
  assert.equal(await page.getByRole("button", {name:"Férias e ausências",exact:true}).count(), 0);
  items = [person(300, "Ana Moura", 3, 1, 11, "Centro")];
  await page.route("**/api/gestao-equipe/organograma/pares", route => route.fulfill({json:{items:[
    {name:"Ricardo Almeida",level:4,key:11,areaKey:1,coordinationKey:11,label:"Capital"},
    {name:"Pedro Souza",level:3,key:301,areaKey:1,coordinationKey:11,label:"Jardins"},
  ]}}));
  await page.route("**/api/auth/me", route => route.fulfill({json:{user:{
    funcional:"300", nome:"Ana Moura", role:"supervisor", isAdmin:false, scope:null,
  }}}));
  await page.reload();
  await page.getByRole("heading", {name:"Minha jornada",exact:true}).waitFor();
  await page.getByRole("heading", {name:"Minha situação",exact:true}).waitFor();
  assert.equal(await page.getByRole("button",{name:"Gerenciar sedes"}).count(),0);
  assert.equal(await page.getByRole("button", {name:"Férias e ausências",exact:true}).count(), 0);
  assert.equal(await page.getByRole("button", {name:"Calendário",exact:true}).count(), 1);
  await page.route("**/api/gestao-equipe/calendario/pares?*", route => route.fulfill({json:{items:[
    {name:"Pedro Souza",label:"Jardins",periods:[{start:"2026-12-03",end:"2026-12-12"}]},
    {name:"João Lima",label:"Norte",periods:[]},
  ]}}));
  await page.getByRole("button",{name:"Calendário",exact:true}).click();
  const peerLine = page.locator(".tc-line").filter({hasText:"Pedro Souza"});
  await peerLine.waitFor();
  await page.mouse.move(0, 0);
  const ownRow = page.locator(".tc-line.tc-own");
  assert.equal(await ownRow.count(), 1);
  assert.match(await ownRow.innerText(), /Ana Moura.*|ANA MOURA/);
  assert.equal(await ownRow.locator(".tc-id").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(255, 241, 244)");
  assert.equal(await page.locator(".tc-filters").count(),0);
  assert.equal(await page.locator(".tc-id:disabled").count(),2);
  assert.equal(await peerLine.locator(".tc-total").innerText(),"10");
  await peerLine.locator(".tc-block").click({force:true});
  assert.equal(await page.getByRole("dialog").count(),0);
  await page.getByRole("button",{name:"Meses",exact:true}).click();
  assert.equal(await peerLine.locator(".tc-month strong").innerText(),"10");
  assert.equal(await ownRow.locator(".tc-month").count(), 12);
  await page.locator("button.tc-id:enabled").click();
  await page.getByRole("dialog").getByRole("button",{name:"Alterar sede"}).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({state:"hidden"});
  await openCurrentOrganogram();
  await page.locator(".tm-org-peers .tm-org-person__open:disabled").first().waitFor();
  assert.equal(await page.locator(".tm-org-person").count(), 3);
  assert.equal(await page.locator(".tm-org-person__open:disabled").count(), 2);
  assert.equal(await page.locator(".tm-org-person:has(button:disabled) .tm-org-network").count(), 0);
  await page.getByRole("button", {name:/Abrir jornada de Ana Moura/}).click();
  await page.getByRole("dialog").getByRole("button",{name:"Alterar sede"}).waitFor();
  assert.deepEqual(errors, []);
  console.log("Organogram desktop UI: background toggle, A4/A3 JPEG and editable PowerPoint downloads, preview, print flow, four-column teams, zoom/pan, journey, back navigation and no browser errors passed.");
}

async function viewportBackground(page) { return page.locator(".tm-org-viewport").evaluate((element) => getComputedStyle(element).backgroundImage); }
async function verifyPdf(path, width, height) {
  const pdf = await PDFDocument.load(await readFile(path));
  assert.equal(pdf.getPageCount(), 1);
  assert.ok(Math.abs(pdf.getPage(0).getWidth() * 25.4 / 72 - width) < 0.01);
  assert.ok(Math.abs(pdf.getPage(0).getHeight() * 25.4 / 72 - height) < 0.01);
  assert.match(pdf.getSubject(), /300 dpi/);
}
