// Importador de planillas Excel con la estructura del bootcamp (LEEME, Evidencias, Biblioteca_FE,
// Matriz_Clasificacion y hojas opcionales Paso4_Exclusiones, Paso3_Escenarios, ISO20121, Consolidado).
// parseWorkbook(wb) recibe un libro de SheetJS y devuelve una "especificación" sin IDs de base de datos.
(function (root) {
  'use strict';
  const Un = root.Units;
  const S = root.STD;

  const val = (ws, addr) => (ws && ws[addr] && ws[addr].v !== undefined && ws[addr].v !== null ? ws[addr].v : null);
  const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const cell = (ws, c, r) => val(ws, c + r);
  const sheet = (wb, ...names) => { for (const n of names) { const k = wb.SheetNames.find((x) => x.toLowerCase() === n.toLowerCase()); if (k) return wb.Sheets[k]; } return null; };
  const maxRow = (ws) => { if (!ws || !ws['!ref']) return 0; const m = ws['!ref'].match(/(\d+)$/); return m ? Number(m[1]) : 0; };
  const toNum = (v) => {
    if (typeof v === 'number') return v;
    let x = str(v).replace(/[\s ]/g, '');
    if (!x) return null;
    if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(x)) x = x.replace(/\./g, ''); // "1.000" (miles en español)
    else if (x.includes(',') && x.includes('.')) x = x.lastIndexOf(',') > x.lastIndexOf('.') ? x.replace(/\./g, '').replace(',', '.') : x.replace(/,/g, '');
    else if (x.includes(',')) x = x.replace(',', '.');
    const n = Number(x);
    return Number.isFinite(n) ? n : null;
  };
  const sentence = (s) => { const raw = str(s); if (raw !== raw.toUpperCase()) return raw; const t = raw.toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
  const match1 = (text, re) => { const m = str(text).match(re); return m ? m[1].trim() : ''; };

  function detectType(wb) {
    const names = wb.SheetNames.map((n) => n.toLowerCase());
    if (names.includes('inventario')) return 'organizacion';
    if (names.some((n) => ['montaje_operacion', 'visitantes', 'catering'].includes(n))) return 'evento';
    if (names.includes('previo') || names.some((n) => n.startsWith('etapa'))) return 'producto';
    const m = sheet(wb, 'Matriz_Clasificacion');
    const h = str(cell(m, 'C', 11)).toLowerCase();
    if (h.includes('alcance')) return 'organizacion';
    if (h.includes('componente')) return 'evento';
    if (h.includes('etapa')) return 'producto';
    return null;
  }

  function qualityOf(text) {
    const t = str(text).toLowerCase();
    if (/estimad/.test(t)) return 'estimated';
    if (/calculad|asignad/.test(t)) return 'calculated';
    if (/primario|medid|medidor|factura|remito|certificado|parte /.test(t)) return 'measured';
    if (/encuesta|supuesto/.test(t)) return 'estimated';
    return 'measured';
  }

  function orgCategory(scopeText, nature) {
    const sc = str(scopeText).toLowerCase(), n = str(nature).toLowerCase();
    if (/alcance\s*1/.test(sc)) {
      if (/estacionari/.test(n)) return 's1_stationary';
      if (/m[oó]vil/.test(n)) return 's1_mobile';
      if (/fugitiv|refrigerante/.test(n)) return 's1_fugitive';
      if (/proceso/.test(n)) return 's1_process';
      if (/suelo|remoci/.test(n)) return 's1_lulucf';
      return 's1_stationary';
    }
    if (/alcance\s*2/.test(sc)) return /calor|vapor|fr[ií]o/.test(n) ? 's2_heat' : 's2_electricity';
    if (/alcance\s*3/.test(sc)) {
      const m = n.match(/cat(?:egor[ií]a)?\.?\s*(\d{1,2})/) || sc.match(/cat(?:egor[ií]a)?\.?\s*(\d{1,2})/);
      if (m && S.byId['s3_' + Number(m[1])]) return 's3_' + Number(m[1]);
    }
    return null;
  }

  function parseWorkbook(wb, fileName) {
    const warnings = [];
    const type = detectType(wb);
    if (!type) throw new Error(`${fileName || 'El archivo'}: no se reconoce la estructura (faltan las hojas Matriz_Clasificacion, Inventario, etapas o componentes).`);
    const leeme = sheet(wb, 'LEEME');
    const matriz = sheet(wb, 'Matriz_Clasificacion');
    const evid = sheet(wb, 'Evidencias');
    const bib = sheet(wb, 'Biblioteca_FE');
    if (!matriz || !evid || !bib) throw new Error(`${fileName || 'El archivo'}: faltan hojas obligatorias (Matriz_Clasificacion, Evidencias o Biblioteca_FE).`);

    const title = str(cell(leeme, 'A', 1));
    const subtitle = str(cell(matriz, 'A', 2));
    const clientName = (subtitle.split('·')[0] || '').trim() || match1(title, /·\s*([^·]+?)\s*\d{4}\s*$/) || 'Cliente importado';
    const year = Number(match1(subtitle + ' ' + title, /(20\d\d)/)) || new Date().getFullYear() - 1;

    // Biblioteca de factores
    const factors = [];
    for (let r = 6; r <= maxRow(bib); r++) {
      const code = str(cell(bib, 'A', r));
      if (!code) continue;
      const value = toNum(cell(bib, 'C', r));
      const pu = Un.parseFactorUnit(cell(bib, 'D', r));
      if (value === null || !pu.unit) { warnings.push(`Factor ${code}: valor o unidad no reconocidos ("${str(cell(bib, 'D', r))}"); se omite.`); continue; }
      factors.push({ code, name: str(cell(bib, 'B', r)) || code, value: value * pu.mult, activity_unit: pu.unit,
        source: str(cell(bib, 'E', r)) || null, notes: str(cell(bib, 'F', r)) || null });
    }

    // Evidencias (dato de actividad, unidad, código de factor, documento, custodio)
    const ev = {};
    for (let r = 6; r <= maxRow(evid); r++) {
      const name = str(cell(evid, 'A', r));
      if (!name) continue;
      ev[name.toLowerCase()] = { qty: toNum(cell(evid, 'B', r)), unitRaw: str(cell(evid, 'C', r)), code: str(cell(evid, 'D', r)),
        doc: str(cell(evid, 'E', r)), custodian: str(cell(evid, 'F', r)), obs: str(cell(evid, 'G', r)) };
    }

    // Matriz de clasificación
    const sources = [];
    for (let r = 12; r <= maxRow(matriz); r++) {
      const name = str(cell(matriz, 'A', r));
      const cls = str(cell(matriz, 'C', r));
      const inc = str(cell(matriz, 'D', r));
      if (!name || (!cls && !inc)) continue;
      const e = ev[name.toLowerCase()] || {};
      const unit = Un.parseUnit(e.unitRaw);
      if (e.unitRaw && !unit) warnings.push(`"${name}": unidad "${e.unitRaw}" no reconocida.`);
      const include = /^s[ií]/i.test(inc) ? 'yes' : /^no/i.test(inc) ? 'no' : 'pending';
      const quality = str(cell(matriz, 'I', r));
      sources.push({
        description: name, classification: cls, include, activityType: str(cell(matriz, 'E', r)),
        justification: str(cell(matriz, 'H', r)), assumptions: include === 'no' ? '' : quality, notes: include === 'no' ? '' : str(cell(matriz, 'J', r)),
        improvement: include === 'no' ? str(cell(matriz, 'J', r)) : '',
        custodian: e.custodian || (type === 'organizacion' ? str(cell(matriz, 'G', r)) : ''),
        allocation: type === 'producto' ? str(cell(matriz, 'G', r)) : '',
        evidence: e.doc || str(cell(matriz, 'B', r)), quantity: e.qty, unit: unit || '', factorCode: e.code, qualityMethod: qualityOf(quality),
        catId: type === 'organizacion' ? orgCategory(cls, cell(matriz, 'E', r)) : null,
      });
      if (!e.code && include !== 'no') warnings.push(`"${name}": no se encontró en Evidencias el dato o el código de factor.`);
    }
    if (!sources.length) throw new Error(`${fileName || 'El archivo'}: la Matriz_Clasificacion no tiene fuentes clasificadas.`);

    const header = { objective: str(cell(matriz, 'A', 5)), unit: str(cell(matriz, 'E', 5)), limits: str(cell(matriz, 'I', 5)) };
    const internal = /uso interno/i.test(header.objective);
    const spec = {
      fileName, type, clientName, year, factors, sources, warnings, header,
      purpose: { objective: header.objective, users: internal ? 'Uso interno: dirección y áreas responsables de los datos.' : '', intendedUse: internal ? 'internal' : '',
        verification: /sin verificaci/i.test(header.objective + header.limits) ? 'none' : 'none' },
    };

    if (type === 'organizacion') {
      spec.name = `Inventario GEI ${year}`;
      spec.groupName = match1(header.limits, /\(([^)]+)\)/) ? `Operaciones bajo control (${match1(header.limits, /\(([^)]+)\)/)})` : 'Operaciones bajo control operacional';
      spec.consolidation = /financier/i.test(header.limits) ? 'financial' : /participaci[oó]n accionaria|equity/i.test(header.limits) ? 'equity' : 'operational';
      sources.filter((s) => !s.catId).forEach((s) => warnings.push(`"${s.description}": no se pudo determinar la categoría GHG; revisala.`));
      const ex = sheet(wb, 'Paso4_Exclusiones');
      spec.exclusions = [];
      for (let r = 5; ex && r <= maxRow(ex); r++) {
        const name = str(cell(ex, 'A', r));
        if (!name) continue;
        const catText = str(cell(ex, 'B', r));
        const nums = (catText.match(/cat\.?\s*([\d\s\-–,y]+)/i) || ['', ''])[1].match(/\d+/g) || [];
        let cats = nums.map(Number);
        if (nums.length === 2 && /[-–]/.test(catText)) { cats = []; for (let k = Number(nums[0]); k <= Number(nums[1]); k++) cats.push(k); }
        const scope = /alcance\s*([123])/i.exec(catText);
        spec.exclusions.push({ name, cats: cats.map((c) => 's3_' + c).filter((id) => S.byId[id]), scope: scope ? Number(scope[1]) : 3,
          reason: str(cell(ex, 'C', r)), needed: str(cell(ex, 'D', r)), responsible: str(cell(ex, 'E', r)) });
      }
    }

    if (type === 'evento') {
      const objName = match1(header.unit, /Objeto:\s*([^(·]+)/) || sentence(title.split('·')[1] || 'Evento');
      const paren = match1(header.unit, /\(([^)]+)\)/);
      spec.name = objName;
      spec.event = {
        name: objName, venue: match1(header.limits, /sede del evento\s*\(([^)]+)\)/i), city: paren.includes(',') ? paren.split(',').pop().trim() : '',
        attendees: toNum(match1(header.unit + ' ' + title + ' ' + str(cell(leeme, 'A', 3)), /([\d.]+)\s*asistentes/i)) || '',
        temporalLimit: match1(header.limits, /L[ií]mite temporal:\s*([^.]+)\./i) || match1(str(cell(leeme, 'A', 3)), /l[ií]mite temporal\s*([^.;]+)/i),
        spatialLimit: match1(header.limits, /L[ií]mite espacial:\s*([^.]+)\./i),
        exclusions: match1(header.limits, /(Excluid[oa]s[^.]*\.)/i),
        startDate: '', endDate: '',
      };
      const iso = sheet(wb, 'ISO20121');
      spec.iso20121 = [];
      for (let r = 6; iso && r <= maxRow(iso); r++) {
        const aspect = str(cell(iso, 'A', r));
        if (!aspect) continue;
        spec.iso20121.push({ aspect, question: str(cell(iso, 'B', r)), evidence: str(cell(iso, 'C', r)), status: str(cell(iso, 'D', r)), responsible: str(cell(iso, 'E', r)), improvement: str(cell(iso, 'F', r)) });
      }
      spec.scenarioAssumptions = parseScenarioAssumptions(sheet(wb, 'Paso3_Escenarios'));
    }

    if (type === 'producto') {
      const prodName = sentence((title.split('·')[1] || '').trim()) || 'Producto';
      spec.name = prodName;
      spec.product = {
        name: prodName, declaredUnit: match1(header.unit, /Unidad declarada:\s*([^.]+)\./i) || match1(str(cell(leeme, 'A', 3)), /Unidad declarada:\s*([^;.]+)/i),
        lotSize: toNum(match1(header.unit + ' ' + str(cell(leeme, 'A', 3)), /lote(?: de)?\s*([\d.]+)/i)) || '',
        boundary: /cuna a tumba|cradle-to-grave/i.test(header.limits) ? 'cuna-tumba' : /puerta a puerta|gate-to-gate/i.test(header.limits) ? 'puerta-puerta' : 'cuna-puerta',
        allocationRule: sources.find((s) => s.allocation) ? sources.find((s) => s.allocation).allocation : '',
        exclusions: match1(header.limits, /(Excluid[oa]s:[^.]*\.)/i),
      };
      // Sensibilidad declarada en el Consolidado: "Aumento de 10% en FE papel"
      const cons = sheet(wb, 'Consolidado');
      spec.sensitivity = [];
      for (let r = 1; cons && r <= maxRow(cons); r++) {
        const t = str(cell(cons, 'A', r));
        const m = t.match(/(aumento|disminuci[oó]n|reducci[oó]n) de\s*([\d.,]+)\s*%\s*en\s*(?:el\s*)?FE\s*(?:del\s*)?(.+)/i);
        if (m) spec.sensitivity.push({ pct: (/aumento/i.test(m[1]) ? 1 : -1) * toNum(m[2]), target: m[3].trim().toLowerCase(), label: t });
      }
    }
    // Hoja opcional Plan_Accion: Acción | Fuente | Reducción % | Esfuerzo | Plazo | Responsable | Descripción
    const pa = sheet(wb, 'Plan_Accion');
    if (pa) {
      let hdr = 0;
      for (let r = 1; r <= Math.min(10, maxRow(pa)); r++) if (/^acci[oó]n/i.test(str(cell(pa, 'A', r)))) { hdr = r; break; }
      spec.actions = [];
      const norm = (v, opts, def) => { const x = str(v).toLowerCase(); return opts.find((o) => x.startsWith(o)) || def; };
      for (let r = (hdr || 1) + 1; hdr && r <= maxRow(pa); r++) {
        const title = str(cell(pa, 'A', r));
        if (!title) continue;
        spec.actions.push({ title, source: str(cell(pa, 'B', r)), reductionPct: toNum(cell(pa, 'C', r)) ?? 0,
          effort: norm(cell(pa, 'D', r), ['bajo', 'medio', 'alto'], 'medio'), term: norm(cell(pa, 'E', r), ['corto', 'mediano', 'largo'], 'mediano'),
          responsible: str(cell(pa, 'F', r)), description: str(cell(pa, 'G', r)) });
      }
    }
    // Hoja opcional Textos_Informe: Campo | Texto (Introducción, Conclusiones, Revisado por, Aprobado por, Usuarios previstos)
    const tx = sheet(wb, 'Textos_Informe');
    if (tx) {
      spec.reportTexts = {};
      for (let r = 1; r <= maxRow(tx); r++) {
        const k = str(cell(tx, 'A', r)).toLowerCase();
        const v = str(cell(tx, 'B', r));
        if (!v) continue;
        if (/introducci/.test(k)) spec.reportTexts.intro = v;
        else if (/conclusi/.test(k)) spec.reportTexts.conclusions = v;
        else if (/revisado/.test(k)) spec.reportTexts.reviewer = v;
        else if (/aprobado/.test(k)) spec.reportTexts.approver = v;
        else if (/usuarios/.test(k)) spec.purpose.users = v;
      }
    }
    return spec;
  }

  function parseScenarioAssumptions(ws) {
    if (!ws) return null;
    const out = {};
    const tests = {
      occNow: /ocupaci[oó]n actual/i, occNew: /ocupaci[oó]n con transporte compartido/i, shiftBus: /pasan a [oó]mnibus/i,
      mealShare: /comidas reemplazadas/i, feLow: /FE hipot[eé]tico men[uú]/i,
    };
    const notes = {};
    for (let r = 1; r <= maxRow(ws); r++) {
      const label = str(cell(ws, 'A', r));
      Object.entries(tests).forEach(([k, re]) => { if (out[k] === undefined && re.test(label)) { out[k] = toNum(cell(ws, 'B', r)); notes[k] = str(cell(ws, 'D', r)); } });
    }
    return Object.values(out).some((v) => v !== null && v !== undefined) ? { ...out, notes } : null;
  }

  // Dos factores son equivalentes si dan los mismos kgCO2e por unidad base de la misma magnitud
  function equivalentFactor(a, b) {
    if (!Un.U[a.activity_unit] || !Un.U[b.activity_unit] || Un.dim(a.activity_unit) !== Un.dim(b.activity_unit)) return false;
    const pa = Number(a.value) / Un.U[a.activity_unit].k, pb = Number(b.value) / Un.U[b.activity_unit].k;
    return Math.abs(pa - pb) <= 1e-9 * Math.max(1, Math.abs(pa));
  }

  root.Importer = { parseWorkbook, detectType, equivalentFactor, orgCategory };
})(typeof window !== 'undefined' ? window : globalThis);
