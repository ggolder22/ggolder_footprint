// Interpretación de resultados: hotspots (Pareto), quick wins y acciones de mejora sugeridas.
(function (root) {
  'use strict';
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

  // ------------------------------------------------------------
  // Hotspots: fuentes que explican el 80% de las emisiones (principio de Pareto)
  // ------------------------------------------------------------
  function hotspots(t, threshold = 80) {
    const total = t.total || 0;
    const rows = t.rows.filter((r) => r.kg > 0).slice().sort((a, b) => b.kg - a.kg);
    let cum = 0;
    const list = rows.map((r) => {
      const before = cum;
      cum += r.kg;
      const share = total > 0 ? (r.kg / total) * 100 : 0;
      const cumShare = total > 0 ? (cum / total) * 100 : 0;
      return { row: r, kg: r.kg, share, cumShare, hotspot: total > 0 && (before / total) * 100 < threshold };
    });
    const hot = list.filter((x) => x.hotspot);
    return { list, hot, hotShare: hot.reduce((a, x) => a + x.share, 0), count: list.length };
  }

  // ------------------------------------------------------------
  // Biblioteca de acciones (orientativa; los porcentajes son rangos típicos a validar en cada caso)
  // effort: bajo | medio | alto · term: corto (<6 meses) | mediano (6-18) | largo (>18)
  // ------------------------------------------------------------
  const LIB = [
    { key: 'elec', match: (c) => c.cat === 's2_electricity' || /electric|kwh|energ[ií]a el[eé]ctrica/.test(c.txt), actions: [
      { title: 'Eficiencia eléctrica: iluminación LED, apagado programado y control de aire comprimido', red: 10, effort: 'bajo', term: 'corto', cost: 'bajo' },
      { title: 'Contratar energía renovable con atributos verificables (MATER / I-REC)', red: 60, effort: 'medio', term: 'mediano', cost: 'medio', note: 'Reduce el Alcance 2 por mercado; el de ubicación no cambia.' },
      { title: 'Autogeneración solar fotovoltaica', red: 25, effort: 'alto', term: 'largo', cost: 'alto' },
    ] },
    { key: 'gas', match: (c) => c.cat === 's1_stationary' || /gas natural|caldera|vapor|glp/.test(c.txt), actions: [
      { title: 'Ajuste de combustión y mantenimiento preventivo de la caldera', red: 5, effort: 'bajo', term: 'corto', cost: 'bajo' },
      { title: 'Aislación de cañerías y recuperación de condensado', red: 8, effort: 'medio', term: 'mediano', cost: 'medio' },
      { title: 'Electrificación del calor (bomba de calor) o biomasa certificada', red: 40, effort: 'alto', term: 'largo', cost: 'alto' },
    ] },
    { key: 'fleet', match: (c) => c.cat === 's1_mobile' || /di[eé]sel|nafta|gasoil|flota|cami[oó]n propio/.test(c.txt), actions: [
      { title: 'Conducción eficiente, control de presión de neumáticos y ralentí', red: 7, effort: 'bajo', term: 'corto', cost: 'bajo' },
      { title: 'Optimización de rutas y carga completa', red: 10, effort: 'medio', term: 'corto', cost: 'bajo' },
      { title: 'Renovación de flota (GNC, híbridos o eléctricos)', red: 30, effort: 'alto', term: 'largo', cost: 'alto' },
    ] },
    { key: 'refrig', match: (c) => c.cat === 's1_fugitive' || /refrigerante|fuga|hfc|r-?4\d\d/.test(c.txt), actions: [
      { title: 'Plan de detección de fugas y mantenimiento preventivo de equipos de frío', red: 50, effort: 'bajo', term: 'corto', cost: 'bajo' },
      { title: 'Registro de balance de refrigerante por equipo (mejora del dato)', red: 0, effort: 'bajo', term: 'corto', cost: 'bajo', data: true },
      { title: 'Reemplazo por refrigerantes de bajo PCG', red: 70, effort: 'alto', term: 'largo', cost: 'alto' },
    ] },
    { key: 'freight', match: (c) => ['s3_4', 's3_9'].includes(c.cat) || /flete|t·km|tkm|transporte (de )?(carga|entrante|insumos)|cami[oó]n de estructuras|veh[ií]culo·km.*(estructura|catering)|entrega/.test(c.txt), actions: [
      { title: 'Consolidar cargas y optimizar rutas con el transportista', red: 10, effort: 'bajo', term: 'corto', cost: 'bajo' },
      { title: 'Elegir proveedores logísticos con flota eficiente o cambio modal a ferrocarril', red: 25, effort: 'medio', term: 'mediano', cost: 'medio' },
    ] },
    { key: 'paper', match: (c) => /cart[oó]n|papel|kraft/.test(c.txt), actions: [
      { title: 'Pedir al proveedor un factor específico o una EPD del cartón (mejora del dato)', red: 0, effort: 'bajo', term: 'corto', cost: 'bajo', data: true },
      { title: 'Aumentar el contenido reciclado o elegir proveedores con menor huella', red: 20, effort: 'medio', term: 'mediano', cost: 'medio' },
      { title: 'Ecodiseño: reducir gramaje y merma de material', red: 10, effort: 'medio', term: 'mediano', cost: 'medio' },
    ] },
    { key: 'purchase', match: (c) => c.cat === 's3_1' || c.cat === 's3_2' || /adhesivo|tinta|insumo|embalaje|material/.test(c.txt), actions: [
      { title: 'Compras con criterio ambiental: insumos de menor impacto y proveedores con EPD', red: 10, effort: 'medio', term: 'mediano', cost: 'medio' },
      { title: 'Reducir consumo y desperdicio del insumo en el proceso', red: 5, effort: 'bajo', term: 'corto', cost: 'bajo' },
    ] },
    { key: 'waste', match: (c) => ['s3_5', 's3_12'].includes(c.cat) || /residuo|recorte|relleno|disposici[oó]n/.test(c.txt), actions: [
      { title: 'Separación en origen y aumento de la recuperación (desvío de relleno)', red: 30, effort: 'bajo', term: 'corto', cost: 'bajo' },
      { title: 'Reducir la generación de residuos en el proceso', red: 15, effort: 'medio', term: 'mediano', cost: 'medio' },
    ] },
    { key: 'travel', match: (c) => c.cat === 's3_6' || /vuelo|avi[oó]n|viaje|hotel/.test(c.txt), actions: [
      { title: 'Política de viajes: videoconferencias y priorizar tren/ómnibus en distancias cortas', red: 25, effort: 'bajo', term: 'corto', cost: 'bajo' },
    ] },
    { key: 'commute', match: (c) => c.cat === 's3_7' || /autos? (de )?asistentes|asistentes en auto|auto particular|desplazamiento|casa.?trabajo/.test(c.txt), actions: [
      { title: 'Programa de auto compartido e incentivos al transporte público', red: 30, effort: 'bajo', term: 'corto', cost: 'bajo' },
      { title: 'Ómnibus o combis contratados por el organizador', red: 20, effort: 'medio', term: 'corto', cost: 'medio' },
    ] },
    { key: 'food', match: (c) => /comida|men[uú]|alimento/.test(c.txt), actions: [
      { title: 'Menú con menos carne y control del desperdicio de alimentos', red: 20, effort: 'bajo', term: 'corto', cost: 'bajo' },
      { title: 'Proveedores de catering locales y de estación', red: 5, effort: 'bajo', term: 'corto', cost: 'bajo' },
    ] },
  ];
  const GENERIC = [{ title: 'Revisar con el área responsable opciones de reducción para esta fuente', red: 5, effort: 'medio', term: 'mediano', cost: 'medio' }];

  // Huella hídrica (la reducción se expresa sobre la huella de escasez de la fuente)
  const WATER_LIB = [
    { key: 'w_riego', match: (c) => ['w_superficial', 'w_subterranea'].includes(c.cat) || /riego|jard[ií]n|parque|c[eé]sped/.test(c.txt), actions: [
      { title: 'Riego por goteo o microaspersión, en horario nocturno y según la demanda del cultivo', red: 30, effort: 'medio', term: 'corto', cost: 'medio' },
      { title: 'Reemplazar césped por especies nativas de bajo requerimiento hídrico (xerojardinería)', red: 40, effort: 'medio', term: 'mediano', cost: 'medio' },
      { title: 'Medir la extracción con caudalímetro (mejora del dato)', red: 0, effort: 'bajo', term: 'corto', cost: 'bajo', data: true },
    ] },
    { key: 'w_red', match: (c) => c.cat === 'w_red' || /agua de red|ba[nñ]o|sanitario|limpieza|lavado/.test(c.txt), actions: [
      { title: 'Detección y reparación de pérdidas; aireadores y mochilas de doble descarga', red: 15, effort: 'bajo', term: 'corto', cost: 'bajo' },
      { title: 'Lavado de vehículos y limpieza en seco o con agua reutilizada', red: 10, effort: 'bajo', term: 'corto', cost: 'bajo' },
      { title: 'Captación de agua de lluvia y reúso de aguas grises para riego', red: 20, effort: 'medio', term: 'mediano', cost: 'medio' },
    ] },
    { key: 'w_paneles', match: (c) => /panel|m[oó]dulo|fotovolt|solar/.test(c.txt), actions: [
      { title: 'Limpieza de paneles en seco (cepillo o robot) y solo cuando la pérdida de generación lo justifica', red: 60, effort: 'bajo', term: 'corto', cost: 'bajo' },
      { title: 'Usar agua desmineralizada en ciclo cerrado o recuperar el agua de lavado', red: 30, effort: 'medio', term: 'mediano', cost: 'medio' },
    ] },
    { key: 'w_elec', match: (c) => c.cat === 'w_elec' || /electric|kwh/.test(c.txt), actions: [
      { title: 'Eficiencia eléctrica: iluminación LED, apagado programado y climatización eficiente', red: 10, effort: 'bajo', term: 'corto', cost: 'bajo' },
      { title: 'Autogeneración solar fotovoltaica (casi no consume agua al operar)', red: 60, effort: 'alto', term: 'largo', cost: 'alto' },
    ] },
    { key: 'w_comb', match: (c) => c.cat === 'w_comb' || /di[eé]sel|nafta|gasoil|combustible/.test(c.txt), actions: [
      { title: 'Conducción eficiente y optimización de rutas para bajar el consumo de combustible', red: 7, effort: 'bajo', term: 'corto', cost: 'bajo' },
    ] },
    { key: 'w_gris', match: (c) => c.cat === 'w_gris' || /efluente|vertido|cloaca/.test(c.txt), actions: [
      { title: 'Reducir la carga en origen: productos de limpieza biodegradables y separación de grasas', red: 20, effort: 'bajo', term: 'corto', cost: 'bajo' },
      { title: 'Tratamiento propio de efluentes antes del vertido', red: 60, effort: 'alto', term: 'largo', cost: 'alto' },
    ] },
    { key: 'w_compras', match: (c) => c.cat === 'w_compras', actions: [
      { title: 'Pedir a los proveedores principales su huella hídrica o una EPD (mejora del dato)', red: 0, effort: 'bajo', term: 'corto', cost: 'bajo', data: true },
      { title: 'Compras con criterio hídrico: proveedores de cuencas con menos estrés', red: 10, effort: 'medio', term: 'mediano', cost: 'medio' },
    ] },
  ];
  const WATER_GENERIC = [{ title: 'Revisar con el área responsable opciones para reducir el consumo de agua de esta fuente', red: 5, effort: 'medio', term: 'mediano', cost: 'medio' }];

  function contextOf(row) {
    const s = row.s;
    const txt = [s.description, s.activityType, s.notes, s.factor && s.factor.name, s.result && s.result.factorCode].filter(Boolean).join(' ').toLowerCase();
    return { cat: s.catId, txt };
  }

  function actionsFor(row, type) {
    const c = contextOf(row);
    const water = type === 'hidrica';
    const hits = (water ? WATER_LIB : LIB).filter((g) => g.match(c));
    const list = (hits.length ? hits.flatMap((g) => g.actions) : water ? WATER_GENERIC : GENERIC);
    const seen = new Set();
    return list.filter((a) => (seen.has(a.title) ? false : seen.add(a.title)));
  }

  // Quick win: esfuerzo bajo, plazo corto y reducción > 0 en una fuente que pesa (≥ 2% del total) o es hotspot
  function suggestions(t) {
    const hs = hotspots(t);
    const out = [];
    hs.list.forEach((h) => {
      actionsFor(h.row, t.type).forEach((a) => {
        const kg = h.kg * num(a.red) / 100;
        const quick = a.effort === 'bajo' && a.term === 'corto' && num(a.red) > 0 && (h.hotspot || h.share >= 2);
        out.push({ sourceId: h.row.s.id, source: h.row.s.description, sourceKg: h.kg, share: h.share, hotspot: h.hotspot, ...a, kg, quick });
      });
    });
    // Ordenar: quick wins primero, luego por reducción estimada
    out.sort((x, y) => (y.quick - x.quick) || (y.kg - x.kg));
    return out;
  }

  function planTotals(t, actions) {
    const bySource = {};
    let kg = 0;
    (actions || []).filter((a) => a.include !== false).forEach((a) => {
      const row = t.rows.find((r) => r.s.id === a.sourceId && !r.derived);
      if (!row) return;
      // Las reducciones sobre la misma fuente no superan el 100% de esa fuente
      const prev = bySource[a.sourceId] || 0;
      const add = Math.min(row.kg * num(a.reductionPct) / 100, row.kg - prev);
      bySource[a.sourceId] = prev + Math.max(0, add);
      kg += Math.max(0, add);
    });
    return { kg, pct: t.total > 0 ? (kg / t.total) * 100 : 0 };
  }

  function actionKg(t, a) {
    const row = t.rows.find((r) => r.s.id === a.sourceId && !r.derived);
    return row ? row.kg * num(a.reductionPct) / 100 : 0;
  }

  // Quick win: esfuerzo bajo, plazo corto y reducción positiva
  const isQuick = (a) => a && a.effort === 'bajo' && a.term === 'corto' && num(a.reductionPct !== undefined ? a.reductionPct : a.red) > 0;

  root.Insights = { hotspots, suggestions, actionsFor, planTotals, actionKg, isQuick };
})(typeof window !== 'undefined' ? window : globalThis);
