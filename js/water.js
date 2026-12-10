// Huella hídrica: ISO 14046:2014 (huella de escasez de agua con el método AWARE) y
// Water Footprint Assessment Manual (Water Footprint Network, 2011: agua azul, verde y gris).
// Sin dependencias de interfaz. El cálculo es local y se rehace en cada lectura (no usa APIs).
(function (root) {
  'use strict';
  const Un = root.Units;
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const isBlank = (v) => v === '' || v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));
  const fmt = (n) => Number(n).toLocaleString('es-AR', { maximumFractionDigits: 4 });

  const COLORS = {
    azul: { name: 'Agua azul', help: 'Agua superficial o subterránea (red, pozo, río, acequia) que se consume: se evapora, se incorpora al producto o vuelve a otra cuenca.' },
    verde: { name: 'Agua verde', help: 'Lluvia almacenada en el suelo y evapotranspirada por la vegetación propia (cultivos, parques).' },
    gris: { name: 'Agua gris', help: 'Volumen de agua dulce necesario para asimilar la carga contaminante de los efluentes hasta los estándares de calidad del cuerpo receptor.' },
  };

  // method: volume (extracción − devolución) · grey (carga / (Cmáx − Cnat)) · library (dato × factor de agua)
  const CATEGORIES = [
    { id: 'w_red', kind: 'directa', color: 'azul', method: 'volume', name: 'Agua de red',
      desc: 'Agua potable de la red pública o de una cooperativa.',
      data: 'Facturas del prestador en m³ por período o lecturas del medidor. Devolución: solo si se conoce el volumen vertido a la misma cuenca.' },
    { id: 'w_subterranea', kind: 'directa', color: 'azul', method: 'volume', name: 'Agua subterránea (pozo propio)',
      desc: 'Extracción de acuíferos con perforaciones propias o controladas.',
      data: 'Caudalímetro del pozo, o horas de bombeo × caudal de la bomba; permiso de explotación.' },
    { id: 'w_superficial', kind: 'directa', color: 'azul', method: 'volume', name: 'Agua superficial (río, canal, acequia, riego)',
      desc: 'Tomas de ríos, canales y acequias, incluido el turno de riego.',
      data: 'Derecho de riego (ha × dotación), turnos usados, aforos o caudalímetros.' },
    { id: 'w_verde', kind: 'directa', color: 'verde', method: 'volume', name: 'Agua verde (lluvia usada por la vegetación)',
      desc: 'Lluvia evapotranspirada por cultivos o parques propios. Se informa aparte: no entra en la huella de escasez.',
      data: 'Superficie, precipitación efectiva y evapotranspiración del cultivo (FAO-56, CROPWAT).' },
    { id: 'w_gris', kind: 'directa', color: 'gris', method: 'grey', name: 'Efluentes (agua gris)',
      desc: 'Dilución necesaria para asimilar la carga contaminante de los efluentes propios.',
      data: 'Volumen vertido y análisis de laboratorio (DBO, nitrógeno, fósforo…), límite de vertido o estándar de calidad del receptor y concentración natural.' },
    { id: 'w_elec', kind: 'indirecta', color: 'azul', method: 'library', name: 'Electricidad adquirida',
      desc: 'Agua consumida para generar la electricidad comprada: evaporación de embalses hidroeléctricos y refrigeración de centrales térmicas.',
      data: 'kWh de las facturas × factor de agua de la red (L/kWh), con su fuente.' },
    { id: 'w_comb', kind: 'indirecta', color: 'azul', method: 'library', name: 'Combustibles',
      desc: 'Agua consumida en la extracción, la refinación y el transporte de los combustibles usados.',
      data: 'Litros o m³ de combustible × factor (L de agua por unidad de combustible).' },
    { id: 'w_compras', kind: 'indirecta', color: 'azul', method: 'library', name: 'Bienes y servicios comprados',
      desc: 'Agua consumida en la producción de insumos, materiales, equipos y servicios comprados.',
      data: 'Cantidades físicas (kg, unidades) × factor de agua del producto (bases de ACV, EPD del proveedor).' },
    { id: 'w_otras', kind: 'indirecta', color: 'azul', method: 'library', name: 'Otras indirectas',
      desc: 'Otros consumos de agua de la cadena de valor (transporte, tratamiento de residuos por terceros, etc.).',
      data: 'Dato de actividad × factor de agua documentado.' },
  ];
  const byId = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
  const KIND = { directa: 'Directa (operativa)', indirecta: 'Indirecta (cadena de suministro)' };

  const PRINCIPLES = [
    { id: 'lifecycle', name: 'Perspectiva de ciclo de vida', help: 'Se consideran el uso directo y el agua de la cadena de suministro dentro de los límites declarados.' },
    { id: 'environmental', name: 'Enfoque ambiental', help: 'Se evalúan los impactos potenciales sobre el agua (escasez), no solo los volúmenes.' },
    { id: 'geographic', name: 'Relevancia geográfica', help: 'Cada consumo se evalúa con el factor de la cuenca donde ocurre (AWARE).' },
    { id: 'completeness', name: 'Integridad', help: 'Se incluyen todos los flujos de agua significativos; las exclusiones se justifican.' },
    { id: 'consistency', name: 'Coherencia', help: 'Métodos y datos aplicados del mismo modo en todo el estudio.' },
    { id: 'transparency', name: 'Transparencia', help: 'Supuestos, factores y fuentes documentados para permitir la verificación.' },
  ];

  const AWARE_INFO = 'AWARE (Available WAter REmaining, WULCA/UNEP-SETAC) mide cuánta agua queda disponible en la cuenca una vez cubiertas las demandas humanas y de los ecosistemas, comparada con el promedio mundial. Va de 0,1 (agua abundante) a 100 (agua muy escasa); 1 equivale al promedio mundial. Los factores por cuenca y por país se publican en wulca-waterlca.org.';

  // ------------------------------------------------------------
  const isWaterFactor = (f) => !!f && f.magnitude === 'agua';
  const libFactor = (lib, id) => (lib || []).find((f) => f.id === id) || null;
  const groupOf = (project, id) => project.groups.find((g) => g.id === id) || null;

  // Factor AWARE que corresponde a la fuente: el propio (indirectas, otra cuenca) o el de la instalación
  function awareOf(s, project) {
    if (!isBlank(s.aware)) return { value: num(s.aware), from: 'fuente', source: s.awareSource || '' };
    const g = groupOf(project, s.groupId);
    if (g && !isBlank(g.aware)) return { value: num(g.aware), from: 'instalacion', source: g.awareSource || '', basin: g.basin || '' };
    return null;
  }

  // Volumen de la fuente en m³ (sin AWARE). Devuelve { m3, withdrawal, returned } o { error }
  function sourceVolume(s, lib) {
    const cat = byId[s.catId];
    if (!cat) return { error: 'Elegí la categoría de agua.' };
    if (cat.method === 'volume') {
      const w = s.water || {};
      const wd = Un.convert(num(w.withdrawal), w.wUnit || 'm3', 'm3');
      const rt = isBlank(w.returned) ? 0 : Un.convert(num(w.returned), w.rUnit || 'm3', 'm3');
      if (wd === null || rt === null) return { error: 'Las cantidades de agua tienen que estar en unidades de volumen.' };
      return { m3: wd - rt, withdrawal: wd, returned: rt };
    }
    if (cat.method === 'grey') {
      const g = s.grey || {};
      const loadKg = Un.convert(num(g.load), g.loadUnit || 'kg', 'kg');
      const dc = num(g.cmax) - num(g.cnat); // mg/L = g/m³
      if (loadKg === null) return { error: 'La carga contaminante tiene que estar en unidades de masa.' };
      if (dc <= 0) return { error: 'La concentración máxima tiene que ser mayor que la natural.' };
      return { m3: (loadKg * 1000) / dc };
    }
    const f = libFactor(lib, s.libraryFactorId);
    if (!f) return { error: 'Elegí un factor de agua de la biblioteca del cliente.' };
    const chk = Un.checkPair(s.unit, f.activity_unit);
    if (!chk.ok) return { error: chk.msg.replace('kgCO₂e/', 'L de agua/') };
    const q = Un.convert(num(s.quantity), s.unit, f.activity_unit);
    return { m3: (q * num(f.value)) / 1000, qtyConverted: q, factor: f };
  }

  // ------------------------------------------------------------
  // Validación de una fuente → { level, issues }
  // ------------------------------------------------------------
  function validateSource(s, ctx) {
    const { project, lib } = ctx;
    const issues = [];
    const add = (level, msg) => issues.push({ level, msg });
    const finish = () => ({ level: issues.some((i) => i.level === 'error') ? 'error' : issues.some((i) => i.level === 'warn') ? 'warn' : 'ok', issues });
    const C = root.Calc;

    if (s.include === 'pending') add('error', 'Falta decidir si la fuente se incluye.');
    if (s.include === 'no') {
      if (!String(s.justification || '').trim()) add('error', 'Justificá por qué se excluye.');
      else if (C && C.lacksDataOnly(s.justification) && !String(s.improvement || '').trim()) add('warn', C.LACK_DATA_MSG);
      return finish();
    }
    const g = groupOf(project, s.groupId);
    if (!g) add('error', 'Asigná la instalación.');
    const cat = byId[s.catId];
    if (!cat) { add('error', 'Elegí la categoría de agua.'); return finish(); }

    if (cat.method === 'volume') {
      const w = s.water || {};
      if (isBlank(w.withdrawal)) add('error', cat.color === 'verde' ? 'Falta el volumen de agua verde.' : 'Falta el volumen extraído.');
      else if (num(w.withdrawal) < 0) add('error', 'El volumen no puede ser negativo.');
      else if (num(w.withdrawal) === 0) add('warn', 'El volumen es 0.');
      if (!isBlank(w.returned) && num(w.returned) < 0) add('error', 'La devolución no puede ser negativa.');
      [w.wUnit || 'm3', w.rUnit || 'm3'].forEach((u) => { if (Un.dim(u) !== 'volumen') add('error', `${Un.label(u)} no es una unidad de volumen.`); });
      const v = sourceVolume(s, lib);
      if (!v.error && v.returned > v.withdrawal) add('error', 'La devolución supera la extracción.');
      if (cat.color === 'azul' && !isBlank(w.returned) && num(w.returned) > 0 && !String(s.returnNote || '').trim()) add('warn', 'Indicá a dónde vuelve el agua (misma cuenca y calidad): solo así se descuenta del consumo.');
    } else if (cat.method === 'grey') {
      const gr = s.grey || {};
      if (!String(gr.pollutant || '').trim()) add('warn', 'Indicá el contaminante crítico (el que exige más dilución).');
      if (isBlank(gr.load)) add('error', 'Falta la carga contaminante.');
      else if (num(gr.load) < 0) add('error', 'La carga no puede ser negativa.');
      if (Un.dim(gr.loadUnit || 'kg') !== 'masa') add('error', 'La carga tiene que estar en unidades de masa.');
      if (isBlank(gr.cmax)) add('error', 'Falta la concentración máxima admisible.');
      if (isBlank(gr.cnat)) add('warn', 'Falta la concentración natural del receptor: se toma 0.');
      if (!isBlank(gr.cmax) && num(gr.cmax) - num(gr.cnat) <= 0) add('error', 'La concentración máxima tiene que ser mayor que la natural.');
    } else {
      const f = libFactor(lib, s.libraryFactorId);
      if (!f) add('error', 'Elegí un factor de agua de la biblioteca del cliente.');
      else if (!isWaterFactor(f)) add('error', `El factor ${f.code} es de emisiones (kgCO₂e), no de agua.`);
      if (isBlank(s.quantity)) add('error', 'Falta el dato de actividad.');
      else if (num(s.quantity) < 0) add('error', 'El dato de actividad no puede ser negativo.');
      else if (num(s.quantity) === 0) add('warn', 'El dato de actividad es 0.');
      if (f && isWaterFactor(f)) {
        const chk = Un.checkPair(s.unit, f.activity_unit);
        if (!chk.ok) add('error', chk.msg.replace('kgCO₂e/', 'L de agua/'));
        else if (chk.convert) add('info', `${chk.msg} ${fmt(num(s.quantity))} ${Un.label(s.unit)} = ${fmt(Un.convert(num(s.quantity), s.unit, f.activity_unit))} ${Un.label(f.activity_unit)}.`);
        if (num(f.value) < 0) add('error', `El factor ${f.code} es negativo.`);
        if (!String(f.source || '').trim()) add('warn', `El factor ${f.code} no tiene fuente o referencia documentada.`);
      }
    }

    if (cat.color === 'azul') {
      const a = awareOf(s, project);
      if (!a) add('error', `Falta el factor AWARE de la cuenca${g ? ` (cargalo en la instalación "${g.name}" o en esta fuente)` : ''}.`);
      else {
        if (a.value < 0.1 || a.value > 100) add('warn', `El factor AWARE (${fmt(a.value)}) está fuera del rango del método (0,1 a 100).`);
        if (cat.kind === 'indirecta' && a.from === 'instalacion') add('warn', 'El agua indirecta se consume donde se genera la energía o se fabrica el insumo, no en la instalación: cargá el factor AWARE de esa región (por ejemplo, el promedio del país). Mientras tanto se usa el de la instalación.');
        if (a.from === 'fuente' && !String(s.awareSource || '').trim()) add('warn', 'Documentá la fuente del factor AWARE de esta fuente.');
      }
    }

    if (!String(s.evidence || '').trim()) add('warn', 'Sin evidencia documental.');
    if (!String(s.custodian || '').trim()) add('warn', 'Sin responsable del dato.');

    const dup = project.sources.find((o) => o !== s && o.include === 'yes' && o.groupId === s.groupId && o.catId === s.catId
      && JSON.stringify([o.water, o.grey, o.libraryFactorId, o.quantity]) === JSON.stringify([s.water, s.grey, s.libraryFactorId, s.quantity]));
    if (dup) add('warn', `Posible doble conteo con "${dup.description}".`);
    return finish();
  }

  function uncertaintyOf(s, cat, f) {
    const q = s.quality || {};
    const uA = num(q.uActivity);
    let uF;
    if (!isBlank(q.uFactor)) uF = num(q.uFactor);
    else if (cat.method === 'library') uF = f && !isBlank(f.uncertainty) ? num(f.uncertainty) : 10;
    else if (cat.method === 'grey') uF = 10;
    else uF = 0;
    return Math.sqrt(uA ** 2 + uF ** 2);
  }

  // ------------------------------------------------------------
  // Agregación. t.total = huella de escasez (m³ equivalentes mundiales, ISO 14046 + AWARE).
  // Cada fila tiene kg = su aporte a la huella de escasez, para reutilizar hotspots y plan.
  // ------------------------------------------------------------
  function compute(project, lib) {
    const ctx = { project, lib };
    const t = {
      type: 'hidrica', total: 0, blue: 0, green: 0, grey: 0, volumetric: 0,
      withdrawal: 0, returned: 0,
      direct: { blue: 0, green: 0, grey: 0, scarcity: 0 }, indirect: { blue: 0, green: 0, grey: 0, scarcity: 0 },
      byCat: {}, byCatM3: {}, byGroup: {}, byGroupM3: {},
      rows: [], pending: [], errors: [], excluded: [], validations: {}, factors: [],
      counts: { total: project.sources.length, included: 0, complete: 0, excluded: 0, pendingDecision: 0, withErrors: 0 },
    };
    const add = (obj, k, v) => { obj[k] = (obj[k] || 0) + v; };
    project.sources.forEach((s) => {
      const v = validateSource(s, ctx);
      t.validations[s.id] = v;
      if (s.include === 'no') { t.counts.excluded++; t.excluded.push(s); return; }
      if (s.include === 'pending') { t.counts.pendingDecision++; t.pending.push(s); return; }
      t.counts.included++;
      if (v.level === 'error') { t.counts.withErrors++; t.pending.push(s); return; }
      const cat = byId[s.catId];
      const vol = sourceVolume(s, lib);
      if (vol.error) { t.pending.push(s); return; }
      t.counts.complete++;
      const a = cat.color === 'azul' ? awareOf(s, project) : null;
      const scarcity = a ? vol.m3 * a.value : 0;
      const key = cat.kind === 'directa' ? 'direct' : 'indirect';
      const colorKey = { azul: 'blue', verde: 'green', gris: 'grey' }[cat.color];
      t[colorKey] += vol.m3;
      t[key][colorKey] += vol.m3;
      t[key].scarcity += scarcity;
      t.total += scarcity;
      if (cat.method === 'volume' && cat.color === 'azul') { t.withdrawal += vol.withdrawal; t.returned += vol.returned; }
      add(t.byCat, s.catId, scarcity); add(t.byCatM3, s.catId, vol.m3);
      add(t.byGroup, s.groupId, scarcity); add(t.byGroupM3, s.groupId, vol.m3);
      t.rows.push({ s, cat, kg: scarcity, m3: vol.m3, color: cat.color, aware: a, withdrawal: vol.withdrawal, returned: vol.returned, qtyConverted: vol.qtyConverted, factor: vol.factor, u: uncertaintyOf(s, cat, vol.factor), share: 1 });
    });
    t.volumetric = t.blue + t.green + t.grey;
    const sumSq = t.rows.reduce((acc, r) => acc + (r.kg * r.u / 100) ** 2, 0);
    t.uncertainty = t.total > 0 ? (Math.sqrt(sumSq) / t.total) * 100 : 0;
    const denom = t.counts.included + t.counts.pendingDecision;
    t.completeness = denom > 0 ? t.counts.complete / denom : 0;
    t.isPartial = t.completeness < 1 || denom === 0;

    const seen = new Set();
    t.rows.forEach((r) => { if (r.factor && !seen.has(r.factor.id)) { seen.add(r.factor.id); t.factors.push({ kind: 'library', f: r.factor }); } });
    return t;
  }

  root.Water = { COLORS, CATEGORIES, byId, KIND, PRINCIPLES, AWARE_INFO, isWaterFactor, awareOf, sourceVolume, validateSource, compute };
})(typeof window !== 'undefined' ? window : globalThis);
