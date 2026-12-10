// Informes: un modelo de bloques por tipo de huella → vista HTML y documento Word (.docx).
window.Report = (function () {
  'use strict';
  const S = window.STD;
  const Un = window.Units;
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const fmtT = (kg, d = 2) => (num(kg) / 1000).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  // kgCO2e: 3 decimales para valores chicos (huellas de producto), 2 para el resto
  const fmtK = (kg, d) => { const dd = d != null ? d : (Math.abs(num(kg)) < 10 ? 3 : 2); return num(kg).toLocaleString('es-AR', { minimumFractionDigits: dd, maximumFractionDigits: dd }); };
  const unidades = (n) => `${fmtN(n, 0)} ${num(n) === 1 ? 'unidad' : 'unidades'}`;
  const fmtN = (n, d = 2) => num(n).toLocaleString('es-AR', { maximumFractionDigits: d });
  const pct = (a, b) => (b > 0 ? (a / b) * 100 : 0);
  const d = (v) => (String(v ?? '').trim() ? String(v) : '—');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Huella hídrica: resultados en m³ (volúmenes) y m³ eq mundiales (escasez, AWARE)
  const isW = (ctx) => ctx.project.type === 'hidrica';
  const fmtM = (m3, dd) => num(m3).toLocaleString('es-AR', { minimumFractionDigits: dd ?? (Math.abs(num(m3)) < 10 ? 2 : 1), maximumFractionDigits: dd ?? (Math.abs(num(m3)) < 10 ? 2 : 1) });
  const UL = (ctx) => (isW(ctx) ? 'm³ eq' : 'kgCO₂e');
  const fmtV = (ctx, v) => (isW(ctx) ? fmtM(v) : fmtK(v));
  const ofTotal = (ctx) => (isW(ctx) ? 'de la huella de escasez' : 'de las emisiones');

  function builder() {
    const B = [];
    return {
      B,
      h1: (text) => B.push({ t: 'h1', text }),
      h2: (text) => B.push({ t: 'h2', text }),
      h3: (text) => B.push({ t: 'h3', text }),
      eyebrow: (text) => B.push({ t: 'eyebrow', text }),
      para: (...runs) => B.push({ t: 'p', runs: runs.map((r) => (typeof r === 'string' ? { text: r } : r)) }),
      note: (text) => B.push({ t: 'p', muted: true, runs: [{ text }] }),
      alert: (text) => B.push({ t: 'alert', text }),
      kv: (rows) => B.push({ t: 'kv', rows }),
      table: (head, rows, opt = {}) => B.push({ t: 'table', head, rows, ...opt }),
      sign: (lines) => B.push({ t: 'sign', lines }),
    };
  }

  const groupName = (p, id) => { const g = p.groups.find((x) => x.id === id); return g ? g.name : '—'; };
  const verifTxt = (v) => ({ none: 'Sin verificación', internal: 'Revisión interna', limited: 'Verificación externa con aseguramiento limitado', reasonable: 'Verificación externa con aseguramiento razonable' }[v] || '—');

  function header(b, ctx, title) {
    const { project: p, client: c, t, draft, version } = ctx;
    if (draft) b.alert(`BORRADOR — Completitud ${fmtN(t.completeness * 100, 0)}%. Este documento no es apto para comunicación externa: faltan fuentes por calcular o hay errores de validación.`);
  }

  function sourcesTable(b, ctx, opt = {}) {
    const { project: p, t } = ctx;
    b.table(['Fuente', S.FOOTPRINT_TYPES[p.type].groupName, ...(opt.cat ? ['Categoría'] : []), 'kgCO₂e', '±%'],
      t.rows.map((r) => [r.s.description + (r.derived ? ' (aguas arriba)' : ''), groupName(p, r.s.groupId),
        ...(opt.cat ? [r.cat ? `${(r.scope === 3 ? '3.' + r.cat.cat : 'A' + r.scope) + ' ' + r.cat.name}\nISO ${r.derived ? r.cat.iso : window.Calc.isoOf(r.s)}${!r.derived && r.s.isoOverride && Number(r.s.isoOverride) !== r.cat.iso ? '* — ' + (r.s.isoJustification || '') : ''}` : '—'] : []), fmtK(r.kg), fmtN(r.u, 0)]),
      { num: opt.cat ? [3, 4] : [2, 3], widths: opt.cat ? [3, 2, 3, 1.4, 0.6] : [4, 3, 2, 1], empty: 'Sin fuentes calculadas.' });
  }

  function factorsTable(b, ctx) {
    const { project: p, t, settings } = ctx;
    b.table(['Factor', 'Valor', 'Fuente', 'Año / región'], t.factors.map((x) => {
      if (x.kind === 'library') return [`${x.f.code} — ${x.f.name}`, `${fmtN(x.f.value, 6)} kgCO₂e/${Un.label(x.f.activity_unit)}`, d(x.f.source), d(x.f.year)];
      if (x.kind === 'climatiq') return [`${x.f.name}\n${x.f.activity_id}`, x.f.factor != null ? `${fmtN(x.f.factor, 6)} ${x.f.unit}` : 'según Climatiq', `${x.f.source}${x.f.source_dataset ? ' · ' + x.f.source_dataset : ''}`, `${d(x.f.year)} · ${d(x.f.region_name || x.f.region)}`];
      const g = p.groups.find((gg) => gg.id === x.s.groupId);
      const trail = (x.s.result.location.trail || []).map((tr) => tr.source || tr.name || '').filter(Boolean).join(', ') || 'factores de red';
      return [`Electricidad de red — ${groupName(p, x.s.groupId)}`, 'ubicación y mercado', `Climatiq Energy API v1.5 (${trail})`, `${d(x.s.elec.year || 'último disp.')} · ${d(g && g.region)}`];
    }), { widths: [3.6, 2.2, 2.8, 1.4], empty: 'Sin factores.' });
    b.note(`Factores de Climatiq: versión de datos ${settings.dataVersion}, PCG IPCC ${settings.calculationMethod.toUpperCase()}. Factores propios: biblioteca del cliente con la fuente indicada.`);
  }

  function exclusions(b, ctx) {
    const ex = ctx.project.sources.filter((s) => s.include === 'no');
    if (ex.length) b.table(['Fuente excluida', 'Justificación', 'Plan de mejora'], ex.map((s) => [s.description, d(s.justification), d(s.improvement)]), { widths: [3, 4, 3] });
    else b.para('No se excluyeron fuentes identificadas.');
  }

  function quality(b, ctx, principles) {
    const { project: p, t } = ctx;
    b.para('Completitud: ', { text: `${fmtN(t.completeness * 100, 0)}%`, b: true }, ` (${t.counts.complete} de ${t.counts.included + t.counts.pendingDecision} fuentes). Incertidumbre combinada estimada: `,
      { text: `±${fmtN(t.uncertainty, 1)}%`, b: true }, ' (propagación de errores, IPCC 2006, enfoque 1).');
    b.para(`Principios confirmados: ${principles.filter((x) => p.purpose.principles[x.id]).map((x) => x.name).join(', ') || 'ninguno'}.`);
  }

  function closing(b, ctx) {
    const { project: p } = ctx;
    b.h2('Declaración');
    b.para(`Este estudio fue preparado tomando como referencia ${S.FOOTPRINT_TYPES[p.type].norms}. ` +
      (p.purpose.verification === 'limited' || p.purpose.verification === 'reasonable'
        ? `Será sometido a ${verifTxt(p.purpose.verification).toLowerCase()} conforme a ${p.type === 'hidrica' ? 'ISO 14046 (revisión crítica)' : 'ISO 14064-3'}.`
        : 'No fue verificado por un tercero independiente.'));
    b.para('Los datos del emisor, sus matrículas y certificaciones, y la firma del profesional responsable se presentan al final del documento.');
  }

  // ------------------------------------------------------------
  // Secciones narrativas y de análisis (comunes a los tres tipos)
  // ------------------------------------------------------------
  const Ins = () => window.Insights;
  const joinNames = (arr) => (arr.length <= 1 ? (arr[0] || '') : `${arr.slice(0, -1).join(', ')} y ${arr[arr.length - 1]}`);
  const EFFORT = { bajo: 'Bajo', medio: 'Medio', alto: 'Alto' };
  const TERM = { corto: 'Corto', mediano: 'Mediano', largo: 'Largo' };
  const paragraphs = (b, text) => String(text || '').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean).forEach((x) => b.para(x));
  const lower1 = (s) => { const x = String(s || ''); return x.charAt(0).toLowerCase() + x.slice(1); };
  const rowLabel = (p, r) => (r.cat && p.type === 'organizacion' ? `${r.scope === 3 ? '3.' + r.cat.cat : 'A' + r.scope} ${r.cat.name}` : groupName(p, r.s.groupId));
  const plannedActions = (ctx) => (ctx.project.actions || []).filter((a) => a.include !== false && String(a.title || '').trim());
  const quickWinsOf = (ctx) => {
    const acts = plannedActions(ctx);
    if (acts.length) return { from: 'plan', list: acts.filter((a) => Ins().isQuick(a)) };
    return { from: 'sugeridas', list: Ins().suggestions(ctx.t).filter((s) => s.quick).slice(0, 8).map((s) => ({ title: s.title, sourceId: s.sourceId, reductionPct: s.red, effort: s.effort, term: s.term, quick: true })) };
  };
  const srcName = (p, id) => { const s = p.sources.find((x) => x.id === id); return s ? s.description : '—'; };

  function execSummary(b, ctx) {
    const { project: p, client: c, t } = ctx;
    const hs = Ins().hotspots(t);
    const acts = plannedActions(ctx);
    const plan = Ins().planTotals(t, acts);
    const qw = quickWinsOf(ctx).list.length;
    b.h2('Resumen ejecutivo');
    if (p.type === 'organizacion') {
      b.para(`Durante ${p.period.year}, ${c.name} emitió ${fmtT(t.total)} tCO₂e${t.isPartial ? ' (resultado parcial)' : ''} dentro de los límites definidos para este inventario. El Alcance 1 representa el ${fmtN(pct(t.s1, t.total), 1)}% del total, el Alcance 2 el ${fmtN(pct(t.s2, t.total), 1)}% y el Alcance 3 el ${fmtN(pct(t.s3, t.total), 1)}%.`);
    } else if (p.type === 'evento') {
      b.para(`${d(p.event.name)} generó ${fmtK(t.total)} kgCO₂e (${fmtT(t.total, 3)} tCO₂e)${t.isPartial ? ', resultado parcial' : ''}${t.perAttendee != null ? `, equivalentes a ${fmtK(t.perAttendee, 2)} kgCO₂e por asistente (${fmtN(p.event.attendees, 0)} asistentes)` : ''}.`);
    } else if (p.type === 'hidrica') {
      b.para(`Durante ${p.period.year}, ${c.name} consumió ${fmtM(t.blue)} m³ de agua azul (${fmtM(t.direct.blue)} m³ en sus instalaciones y ${fmtM(t.indirect.blue)} m³ en su cadena de suministro)${t.isPartial ? ', resultado parcial' : ''}. Ponderado por la escasez de agua de cada cuenca (método AWARE, ISO 14046), ese consumo equivale a una huella de escasez de ${fmtM(t.total)} m³ equivalentes mundiales.`);
      if (t.green > 0 || t.grey > 0) b.para(`Además, se informan aparte ${fmtM(t.green)} m³ de agua verde y ${fmtM(t.grey)} m³ de agua gris (volumen necesario para diluir los efluentes).`);
    } else {
      b.para(`La huella de carbono de ${lower1(d(p.product.declaredUnit))} es de ${t.perUnit != null ? fmtK(t.perUnit, 4) : '—'} kgCO₂e${t.isPartial ? ' (resultado parcial)' : ''}, con un límite ${lower1(S.PRODUCT_BOUNDARIES[p.product.boundary] || '')}. El lote estudiado (${unidades(p.product.lotSize)}) suma ${fmtK(t.total)} kgCO₂e.`);
    }
    if (hs.hot.length) b.para(`${hs.hot.length === 1 ? 'Una fuente concentra' : `${hs.hot.length} de las ${hs.count} fuentes concentran`} el ${fmtN(hs.hotShare, 0)}% ${ofTotal(ctx)} (puntos críticos o hotspots): ${joinNames(hs.hot.slice(0, 5).map((h) => lower1(h.row.s.description)))}.`);
    if (acts.length) b.para(`El plan de acción propone ${acts.length} medida${acts.length === 1 ? '' : 's'}${qw ? `, ${qw} de ellas de implementación rápida (quick wins)` : ''}, con un potencial de reducción estimado de ${fmtV(ctx, plan.kg)} ${UL(ctx)} (${fmtN(plan.pct, 1)}% del total).`);
    else if (qw) b.para(`Se identificaron ${qw} oportunidades de reducción de bajo esfuerzo (quick wins), detalladas en este informe.`);
    const exS3 = p.type === 'organizacion' ? S.CATEGORIES.filter((cat) => cat.scope === 3 && p.boundaries.categories[cat.id].status === 'excluded').length : 0;
    const exSrc = p.sources.filter((s) => s.include === 'no').length;
    if (exS3 || exSrc) b.para(`El estudio no es exhaustivo: ${[exS3 ? `${exS3} categorías del Alcance 3` : '', exSrc ? `${exSrc} fuente${exSrc === 1 ? '' : 's'} identificada${exSrc === 1 ? '' : 's'}` : ''].filter(Boolean).join(' y ')} quedaron fuera del cálculo, con su justificación y un plan para incorporarlas.`);
  }

  const NORMS_TEXT = {
    organizacion: 'El inventario se elaboró siguiendo el GHG Protocol Corporate Standard y la norma ISO 14064-1:2018. Ambos marcos ordenan las emisiones según su origen —directas (Alcance 1 / categoría 1), indirectas por energía importada (Alcance 2 / categoría 2) y otras indirectas de la cadena de valor (Alcance 3 / categorías 3 a 6)— y exigen aplicar los principios de pertinencia, integridad, coherencia, transparencia y exactitud.',
    evento: 'La cuantificación de gases de efecto invernadero sigue el GHG Protocol; la gestión sostenible del evento se evalúa con el enfoque de ISO 20121:2024, que no genera emisiones por sí misma. El resultado se expresa por evento y por asistente, y no se suma al inventario corporativo ni a la huella de productos.',
    hidrica: 'El estudio sigue ISO 14046:2014, que evalúa la huella hídrica con enfoque de ciclo de vida, y el Water Footprint Assessment Manual de la Water Footprint Network (2011) para el inventario por colores. El indicador principal es la huella de escasez de agua, calculada con el método AWARE recomendado por WULCA (UNEP-SETAC). La huella hídrica no se suma a las huellas de carbono: mide un recurso distinto, en otra unidad.',
    producto: 'El estudio sigue ISO 14067:2018 y el GHG Protocol Product Life Cycle Standard, con el enfoque de ciclo de vida de ISO 14040/14044. El resultado corresponde a la unidad declarada y al límite del sistema definidos, y no es comparable con otros productos sin reglas de categoría de producto (PCR) comunes.',
  };
  function intro(b, ctx) {
    const { project: p, client: c } = ctx;
    b.h2('Introducción y contexto');
    b.h3('Organización que informa');
    b.kv([['Razón social', d(c.name)], ['CUIT', d(S.formatCuit(c.cuit))], ['Sector', d(c.sector)],
      ['Domicilio', d([c.address, c.province].filter(Boolean).join(', '))], ['Responsable del estudio', d([p.purpose.responsible, p.purpose.responsibleRole].filter(Boolean).join(', '))]]);
    b.h3('Encargo y objetivo');
    if (String(p.report && p.report.intro || '').trim()) { paragraphs(b, p.report.intro); }
    else {
      const what = { hidrica: `la evaluación de su huella hídrica correspondiente a ${p.period.year}`, organizacion: `el inventario de gases de efecto invernadero (GEI) correspondiente a ${p.period.year}`, evento: `la medición de la huella de carbono de ${d(p.event && p.event.name)}`, producto: `la huella de carbono de ${lower1(d(p.product && p.product.name))}` }[p.type];
      b.para(`${c.name}${c.sector ? `, organización del sector ${lower1(c.sector)},` : ''} encomendó ${what}. ${p.purpose.objective ? `El objetivo del estudio es: ${lower1(p.purpose.objective)}` : ''}`);
      b.para(`${p.purpose.users ? `Usuarios previstos: ${lower1(p.purpose.users)} ` : ''}${p.purpose.verification === 'limited' || p.purpose.verification === 'reasonable' ? `El estudio será sometido a ${verifTxt(p.purpose.verification).toLowerCase()}${isW(ctx) ? ' (revisión crítica, ISO 14046)' : ' (ISO 14064-3)'}.` : `El estudio no fue verificado por un tercero independiente; para una comunicación pública se recomienda ${isW(ctx) ? 'una revisión crítica independiente (ISO 14046)' : 'su verificación (ISO 14064-3)'}.`}`);
    }
    b.para(NORMS_TEXT[p.type]);
    if (String(p.purpose.scopeNotes || '').trim()) b.para({ text: 'Alcance declarado: ', b: true }, p.purpose.scopeNotes);
  }

  function hotspotsSection(b, ctx) {
    const { project: p, t } = ctx;
    const hs = Ins().hotspots(t);
    b.h2('Puntos críticos (hotspots)');
    if (!hs.list.length) { b.para('Sin fuentes calculadas.'); return; }
    b.para(`Siguiendo el principio de Pareto, se consideran puntos críticos las fuentes que, ordenadas de mayor a menor, explican el 80% ${ofTotal(ctx)}. En este estudio, ${hs.hot.length} de ${hs.count} fuentes concentran el ${fmtN(hs.hotShare, 0)}% del total: son las que deben priorizarse tanto para reducir ${isW(ctx) ? 'el consumo de agua' : 'emisiones'} como para mejorar la calidad de los datos.${isW(ctx) ? ' El ranking usa la huella de escasez: el agua verde y la gris se analizan aparte.' : ''}`);
    b.table(['#', 'Fuente', p.type === 'organizacion' ? 'Categoría' : S.FOOTPRINT_TYPES[p.type].groupName, UL(ctx), '%', '% acumulado'],
      hs.list.map((h, i) => [String(i + 1), `${h.row.s.description}${h.row.derived ? ' (aguas arriba)' : ''}${h.hotspot ? '\nHOTSPOT' : ''}`, rowLabel(p, h.row), fmtV(ctx, h.kg), fmtN(h.share, 1), fmtN(h.cumShare, 1)]),
      { num: [0, 3, 4, 5], widths: [0.5, 3.4, 2.8, 1.5, 0.9, 1.2] });
  }

  function actionsSection(b, ctx) {
    const { project: p, t } = ctx;
    const qw = quickWinsOf(ctx);
    b.h2('Oportunidades de reducción: quick wins');
    b.para('Los quick wins son medidas de bajo esfuerzo y costo, aplicables en el corto plazo sobre fuentes con peso relevante en la huella. Permiten mostrar resultados rápidos mientras se preparan las acciones estructurales.');
    if (qw.list.length) b.table(['Acción', 'Fuente', 'Reducción estimada', 'Plazo'], qw.list.map((a) => [a.title, srcName(p, a.sourceId), `${fmtN(a.reductionPct, 0)}% · ${fmtV(ctx, Ins().actionKg(t, a))} ${UL(ctx)}`, TERM[a.term] || d(a.term)]), { widths: [4.5, 2.5, 2, 1] });
    else b.para('No se identificaron quick wins con los datos disponibles.');
    if (qw.from === 'sugeridas' && qw.list.length) b.note('Medidas sugeridas automáticamente a partir de las fuentes de mayor peso; deben validarse con el cliente.');

    const acts = plannedActions(ctx);
    b.h2('Plan de acción');
    if (acts.length) {
      const tot = Ins().planTotals(t, acts);
      b.table(['Acción', 'Fuente', 'Reducción', 'Esfuerzo', 'Plazo', 'Responsable'],
        [...acts.map((a) => [`${a.title}${Ins().isQuick(a) ? '\nQUICK WIN' : ''}${a.description ? '\n' + a.description : ''}`, srcName(p, a.sourceId), `${fmtN(a.reductionPct, 0)}%\n${fmtV(ctx, Ins().actionKg(t, a))} ${UL(ctx)}`, EFFORT[a.effort] || d(a.effort), TERM[a.term] || d(a.term), d(a.responsible)]),
          ['Potencial total de reducción', '', `${fmtV(ctx, tot.kg)} ${UL(ctx)}\n${fmtN(tot.pct, 1)}% del total`, '', '', '']],
        { total: acts.length, widths: [3.6, 2, 1.6, 0.9, 0.9, 1.4] });
      b.note('Las reducciones son estimaciones orientativas, basadas en rangos típicos de cada medida; deben validarse con datos del cliente antes de fijar metas.');
    } else b.para('Todavía no se definió un plan de acción para este estudio.');

    // Mejora de la calidad de los datos
    const items = [];
    p.sources.filter((s) => s.include === 'yes' && ['estimated', 'spend'].includes(s.quality && s.quality.method)).forEach((s) => items.push([s.description, 'Dato estimado', 'Reemplazar la estimación por registros medidos (medidores, facturas, partes de mantenimiento).']));
    p.sources.filter((s) => s.include === 'no').forEach((s) => items.push([s.description, 'Fuente excluida', d(s.improvement || s.justification)]));
    if (p.type === 'organizacion') S.CATEGORIES.filter((cat) => p.boundaries.categories[cat.id].status === 'excluded' && p.boundaries.categories[cat.id].improvement).forEach((cat) => items.push([`${cat.scope === 3 ? '3.' + cat.cat : 'A' + cat.scope} ${cat.name}`, 'Categoría excluida', p.boundaries.categories[cat.id].improvement]));
    b.h3('Plan de mejora de los datos');
    if (items.length) b.table(['Fuente o categoría', 'Situación', 'Acción de mejora'], items, { widths: [3.2, 1.6, 5.2] });
    else b.para('Todos los datos incluidos son medidos o calculados y no hay exclusiones pendientes de incorporar.');
  }

  function conclusions(b, ctx) {
    const { project: p, t } = ctx;
    b.h2('Conclusiones y recomendaciones');
    if (String(p.report && p.report.conclusions || '').trim()) { paragraphs(b, p.report.conclusions); return; }
    const hs = Ins().hotspots(t);
    const acts = plannedActions(ctx);
    const plan = Ins().planTotals(t, acts);
    const top = hs.list[0];
    if (top) b.para(`La fuente de mayor peso es ${lower1(top.row.s.description)} (${fmtN(top.share, 1)}% del total). La gestión de la huella debe comenzar por los puntos críticos identificados, que explican el ${fmtN(hs.hotShare, 0)}% ${ofTotal(ctx)}.`);
    if (acts.length) b.para(`La implementación del plan de acción permitiría reducir del orden de ${fmtV(ctx, plan.kg)} ${UL(ctx)} (${fmtN(plan.pct, 1)}%). Se recomienda comenzar por los quick wins y asignar responsables y plazos a cada medida.`);
    b.para(`Como próximos pasos se recomienda: (1) mejorar la calidad de los datos de las fuentes estimadas y de mayor peso; (2) incorporar en el próximo período las fuentes y categorías excluidas; (3) repetir la medición con la misma metodología para seguir la evolución y fijar metas de reducción; y (4) si los resultados se comunicarán públicamente, someter el estudio a ${isW(ctx) ? 'una revisión crítica independiente' : 'verificación independiente'}.`);
  }

  function calcMemory(b, ctx) {
    const { project: p, t, lib } = ctx;
    b.h2('Anexo A — Memoria de cálculo');
    b.para('Detalle de cada cálculo: dato de actividad × factor de emisión = emisiones. Permite reconstruir y verificar cada resultado (trazabilidad).');
    const rows = t.rows.map((r) => {
      const s = r.s;
      const share = r.share !== undefined && r.share < 1 ? ` × ${fmtN(r.share * 100, 1)}% consolidado` : '';
      let dato = '', factor = '', calc = '';
      if (r.derived) {
        dato = `${fmtN(s.elec.energy, 2)} ${s.elec.unit}`; factor = 'Extracción de combustibles y pérdidas de T&D\nClimatiq Energy API'; calc = `Emisiones aguas arriba de la electricidad${share}`;
      } else if (s.method === 'library') {
        const f = window.Calc.libFactor(lib, s.libraryFactorId);
        dato = `${fmtN(s.quantity, 4)} ${Un.label(s.unit)}`;
        if (f) {
          factor = `${f.code} = ${fmtN(f.value, 6)} kgCO₂e/${Un.label(f.activity_unit)}\n${d(f.source)}`;
          const conv = s.unit !== f.activity_unit ? `${fmtN(s.quantity, 4)} ${Un.label(s.unit)} = ${fmtN(Un.convert(num(s.quantity), s.unit, f.activity_unit), 6)} ${Un.label(f.activity_unit)}; ` : '';
          calc = `${conv}${fmtN(Un.convert(num(s.quantity), s.unit, f.activity_unit), 6)} × ${fmtN(f.value, 6)}${share} = ${fmtK(r.kg)}`;
        }
      } else if (s.method === 'climatiq' && s.factor) {
        const spec = S.UNIT_TYPES[s.factor.unit_type] || [];
        dato = spec.map((q) => `${fmtN(s.params[q.key], 4)} ${s.params[q.key + '_unit'] || ''}`.trim()).join(' × ');
        factor = `${s.factor.name}\n${s.factor.source}${s.factor.year ? ' ' + s.factor.year : ''} · ${s.factor.activity_id}`;
        calc = `Cálculo de Climatiq (PCG ${String(s.result && s.result.gwp || '').toUpperCase()})${share} = ${fmtK(r.kg)}`;
      } else if (s.method === 'electricity') {
        dato = `${fmtN(s.elec.energy, 2)} ${s.elec.unit}`; factor = `Factor de red (${p.settings.scope2Totals === 'market' ? 'mercado' : 'ubicación'})\nClimatiq Energy API`; calc = `Consumo × factor de red${share} = ${fmtK(r.kg)}`;
      }
      const ev = [s.evidence ? `Evidencia: ${s.evidence}` : '', s.custodian ? `Responsable: ${s.custodian}` : ''].filter(Boolean).join(' · ');
      return [`${s.description}${r.derived ? ' (aguas arriba)' : ''}\n${rowLabel(p, r)}`, `${dato}${ev ? '\n' + ev : ''}`, factor, calc, fmtK(r.kg)];
    });
    rows.push(['Total', '', '', '', fmtK(t.total)]);
    b.table(['Fuente', 'Dato de actividad', 'Factor de emisión', 'Cálculo', 'kgCO₂e'], rows, { num: [4], total: rows.length - 1, widths: [2.4, 2.2, 2.4, 2.4, 1.2] });
    const notes = p.sources.filter((s) => s.include === 'yes' && (s.assumptions || s.notes));
    if (notes.length) {
      b.h3('Supuestos y observaciones por fuente');
      b.table(['Fuente', 'Calidad / supuestos', 'Observaciones'], notes.map((s) => [s.description, d(s.assumptions), d(s.notes)]), { widths: [2.5, 4, 3.5] });
    }
  }

  // ------------------------------------------------------------
  function orgModel(ctx) {
    const { project: p, client: c, t } = ctx;
    const b = builder();
    const s2name = p.settings.scope2Totals === 'market' ? 'mercado' : 'ubicación';
    const statusTxt = { included: 'Incluida', excluded: 'Excluida', pending: 'Por evaluar' };
    const catLabel = (cat) => `${cat.scope === 3 ? '3.' + cat.cat : 'A' + cat.scope} ${cat.name}`;
    header(b, ctx, `${d(c.name)} — Inventario de GEI ${p.period.year}`);

    execSummary(b, ctx);
    b.h3('Indicadores clave');
    b.table(['Indicador', 'Valor'], [
      [`Emisiones totales (Alcance 2 por ${s2name})${t.isPartial ? ' — PARCIAL' : ''}`, fmtT(t.total) + ' tCO₂e'],
      ['Alcance 1', fmtT(t.s1) + ' tCO₂e'], ['Alcance 2 — ubicación / mercado', `${fmtT(t.s2loc)} / ${fmtT(t.s2mkt)} tCO₂e`], ['Alcance 3', fmtT(t.s3) + ' tCO₂e'],
      ['Completitud', fmtN(t.completeness * 100, 0) + '%'], ['Incertidumbre combinada', '±' + fmtN(t.uncertainty, 1) + '%'],
    ], { num: [1] });

    intro(b, ctx);
    b.h2('Propósito y usuarios');
    b.kv([['Objetivo', d(p.purpose.objective)], ['Usuarios previstos', d(p.purpose.users)], ['Verificación', verifTxt(p.purpose.verification) + (p.purpose.verifier ? ' — ' + p.purpose.verifier : '')],
      ['Período', `${p.period.start} a ${p.period.end}`]]);

    b.h2('Límites organizacionales');
    b.para('Enfoque de consolidación: ', { text: S.CONSOLIDATION[p.consolidation].name, b: true }, '. ' + S.CONSOLIDATION[p.consolidation].help);
    b.table(['Instalación', 'Región', 'Domicilio', '% consolidado'], p.groups.map((g) => [d(g.name), d(g.region), d(g.address), fmtN(window.Calc.groupShare(p, g.id) * 100, 1) + '%']), { num: [3], widths: [3, 1, 4, 2] });

    b.h2('Límites de informe');
    b.para(`Umbral de materialidad para exclusiones: ${fmtN(p.boundaries.materiality, 1)}% de las emisiones totales.`);
    b.table(['Alcance / categoría', 'ISO', 'Estado', 'Criterios / justificación'], S.CATEGORIES.map((cat) => {
      const st = p.boundaries.categories[cat.id];
      const crit = S.RELEVANCE_CRITERIA.filter((r) => st.criteria && st.criteria[r.id]).map((r) => r.label).join(', ');
      return [catLabel(cat), String(cat.iso), statusTxt[st.status], [crit, st.justification].filter(Boolean).join(' — ')];
    }), { widths: [3.2, 0.7, 1.2, 4.9] });

    b.h2('Año base');
    b.kv([['Año base', String(p.baseYear.year)], ['Justificación', d(p.baseYear.justification)], ['Política de recálculo', `${d(p.baseYear.policy)} Umbral: ${fmtN(p.baseYear.threshold, 1)}%.`]]);

    b.h2('Resultados');
    b.table(['Alcance', 'tCO₂e', '%'], [
      ['Alcance 1 — emisiones directas', fmtT(t.s1), fmtN(pct(t.s1, t.total), 1)],
      ['Alcance 2 — basado en ubicación', fmtT(t.s2loc), p.settings.scope2Totals === 'location' ? fmtN(pct(t.s2, t.total), 1) : '—'],
      ['Alcance 2 — basado en mercado', fmtT(t.s2mkt), p.settings.scope2Totals === 'market' ? fmtN(pct(t.s2, t.total), 1) : '—'],
      ['Alcance 3 — otras indirectas', fmtT(t.s3), fmtN(pct(t.s3, t.total), 1)],
      [`Total (Alcance 2 por ${s2name})${t.isPartial ? ' — PARCIAL' : ''}`, fmtT(t.total), '100'],
      ['Remociones (no netas)', fmtT(t.removals), ''], ['CO₂ biogénico (fuera de alcances)', fmtT(t.biogenic), ''],
    ], { num: [1, 2], total: 4, sub: [5, 6], widths: [6, 2, 2] });
    b.h3('Por categoría ISO 14064-1');
    b.table(['Categoría', 'tCO₂e'], Object.entries(S.ISO_CATEGORIES).map(([k, l]) => [l, fmtT(t.byIso[k] || 0)]), { num: [1], widths: [8, 2] });
    b.h3('Por instalación');
    b.table(['Instalación', 'tCO₂e'], p.groups.map((g) => [g.name, fmtT(t.byGroup[g.id] || 0)]), { num: [1], widths: [8, 2] });
    b.h3('Detalle por fuente');
    sourcesTable(b, ctx, { cat: true });

    hotspotsSection(b, ctx);
    actionsSection(b, ctx);
    b.h2('Metodología y factores de emisión');
    b.para('Emisiones = dato de actividad × factor de emisión. Cuando la unidad del dato difiere de la del factor dentro de la misma magnitud, se convierte antes de multiplicar. El Alcance 2 se reporta por los métodos de ubicación y de mercado (GHG Protocol Scope 2 Guidance).');
    b.note('Los factores de emisión utilizados se detallan en el Anexo B y cada cálculo en el Anexo A (memoria de cálculo).');
    b.h2('Exclusiones');
    const exCats = S.CATEGORIES.filter((cat) => p.boundaries.categories[cat.id].status === 'excluded');
    if (exCats.length) b.table(['Categoría excluida', 'Justificación', 'Plan de mejora'], exCats.map((cat) => [catLabel(cat), d(p.boundaries.categories[cat.id].justification), d(p.boundaries.categories[cat.id].improvement)]), { widths: [3.2, 4, 2.8] });
    b.note('El mapa de equivalencias GHG Protocol → ISO 14064-1 es orientativo. Las fuentes marcadas con * en el detalle tienen una categoría ISO asignada manualmente, con su justificación.');
    exclusions(b, ctx);
    b.h2('Calidad e incertidumbre');
    quality(b, ctx, S.PRINCIPLES);
    conclusions(b, ctx);
    closing(b, ctx);
    calcMemory(b, ctx);
    b.h2('Anexo B — Factores de emisión utilizados');
    factorsTable(b, ctx);
    return b.B;
  }

  function eventModel(ctx) {
    const { project: p, t, lib } = ctx;
    const e = p.event;
    const b = builder();
    header(b, ctx, `Huella de carbono del evento: ${d(e.name)}`);
    execSummary(b, ctx);
    b.h3('Indicadores clave');
    b.table(['Indicador', 'Valor'], [
      [`Huella del evento${t.isPartial ? ' — PARCIAL' : ''}`, `${fmtK(t.total)} kgCO₂e (${fmtT(t.total, 3)} tCO₂e)`],
      ['Asistentes', fmtN(e.attendees, 0)], ['Indicador por asistente', t.perAttendee != null ? fmtK(t.perAttendee, 3) + ' kgCO₂e/asistente' : '—'],
      ['Completitud', fmtN(t.completeness * 100, 0) + '%'], ['Incertidumbre combinada', '±' + fmtN(t.uncertainty, 1) + '%'],
    ], { num: [1] });
    intro(b, ctx);
    b.h2('Objetivo y límites del estudio');
    b.kv([['Objetivo', d(p.purpose.objective)], ['Usuarios previstos', d(p.purpose.users)], ['Lugar', d([e.venue, e.city].filter(Boolean).join(', '))],
      ['Fechas', `${d(e.startDate)} a ${d(e.endDate)}`], ['Límite temporal', d(e.temporalLimit)], ['Límite espacial', d(e.spatialLimit)], ['Exclusiones del límite', d(e.exclusions)]]);
    b.h2('Resultados por componente');
    b.table(['Componente', 'kgCO₂e', 'kgCO₂e/asistente', '%'], [...p.groups.map((g) => {
      const v = t.byGroup[g.id] || 0;
      return [g.name, fmtK(v), num(e.attendees) > 0 ? fmtK(v / num(e.attendees), 3) : '—', fmtN(pct(v, t.total), 1)];
    }), [`Total${t.isPartial ? ' — PARCIAL' : ''}`, fmtK(t.total), t.perAttendee != null ? fmtK(t.perAttendee, 3) : '—', '100']], { num: [1, 2, 3], total: p.groups.length, widths: [4, 2, 2, 2] });
    b.h3('Detalle por fuente');
    sourcesTable(b, ctx);
    if ((p.scenarios || []).length) {
      b.h2('Escenarios de reducción');
      b.table(['Escenario', 'Descripción', 'kgCO₂e', 'Reducción'], p.scenarios.map((sc) => {
        const r = window.Calc.scenarioResult(p, lib, sc, t);
        return [d(sc.name), d(sc.description), fmtK(r.total), `${fmtK(r.reduction)} kg (${fmtN(r.reductionPct, 1)}%)`];
      }), { num: [2, 3], widths: [2.5, 4.5, 1.5, 2] });
    }
    hotspotsSection(b, ctx);
    actionsSection(b, ctx);
    b.h2('Metodología y factores de emisión');
    b.para('Emisiones = dato de actividad × factor de emisión. Los traslados en auto se expresan en vehículo·km y los de ómnibus en pasajero·km, con factores en la misma unidad. La huella del evento no se suma a la huella organizacional ni a la de producto.');
    b.note('Los factores de emisión utilizados se detallan en el Anexo B y cada cálculo en el Anexo A (memoria de cálculo).');
    b.h2('Exclusiones');
    exclusions(b, ctx);
    if ((p.iso20121 || []).length) {
      b.h2('Gestión sostenible del evento (ISO 20121)');
      b.note('Evaluación cualitativa: no genera tCO₂e ni sustituye la cuantificación de GEI.');
      b.table(['Aspecto', 'Estado', 'Responsable', 'Mejora propuesta'], p.iso20121.map((a) => [`${a.aspect}\n${a.question}`, d(a.status), d(a.responsible), d(a.improvement)]), { widths: [4, 1.5, 1.5, 3] });
    }
    b.h2('Calidad e incertidumbre');
    quality(b, ctx, S.PRINCIPLES);
    conclusions(b, ctx);
    closing(b, ctx);
    calcMemory(b, ctx);
    b.h2('Anexo B — Factores de emisión utilizados');
    factorsTable(b, ctx);
    return b.B;
  }

  function productModel(ctx) {
    const { project: p, t, lib } = ctx;
    const pr = p.product;
    const b = builder();
    header(b, ctx, `Huella de carbono de producto: ${d(pr.name)}`);
    execSummary(b, ctx);
    b.h3('Indicadores clave');
    b.table(['Indicador', 'Valor'], [
      [`Huella por unidad declarada${t.isPartial ? ' — PARCIAL' : ''}`, t.perUnit != null ? `${fmtK(t.perUnit, 4)} kgCO₂e / ${d(pr.declaredUnit)}` : '—'],
      [`Huella del lote estudiado (${unidades(pr.lotSize)})`, `${fmtK(t.total)} kgCO₂e`],
      ['Límite del sistema', d(S.PRODUCT_BOUNDARIES[pr.boundary])], ['Completitud', fmtN(t.completeness * 100, 0) + '%'], ['Incertidumbre combinada', '±' + fmtN(t.uncertainty, 1) + '%'],
    ], { num: [1] });
    intro(b, ctx);
    b.h2('Objetivo y alcance del estudio');
    b.kv([['Objetivo', d(p.purpose.objective)], ['Usuarios previstos', d(p.purpose.users)], ['Unidad declarada / funcional', d(pr.declaredUnit)],
      ['Tamaño del lote', fmtN(pr.lotSize, 0) + ' unidades'], ['Límite del sistema', d(S.PRODUCT_BOUNDARIES[pr.boundary])], ['Regla de asignación', d(pr.allocationRule)], ['Exclusiones del límite', d(pr.exclusions)]]);
    b.h2('Resultados por etapa');
    b.table(['Etapa', 'kgCO₂e lote', 'kgCO₂e/unidad', '%'], [...p.groups.map((g) => {
      const v = t.byGroup[g.id] || 0;
      return [g.name, fmtK(v), num(pr.lotSize) > 0 ? fmtK(v / num(pr.lotSize), 4) : '—', fmtN(pct(v, t.total), 1)];
    }), [`Total${t.isPartial ? ' — PARCIAL' : ''}`, fmtK(t.total), t.perUnit != null ? fmtK(t.perUnit, 4) : '—', '100']], { num: [1, 2, 3], total: p.groups.length, widths: [4, 2, 2, 2] });
    b.h3('Detalle por fuente');
    b.table(['Fuente', 'Etapa', 'Asignación', 'kgCO₂e'], t.rows.map((r) => [r.s.description, groupName(p, r.s.groupId), d(r.s.allocation), fmtK(r.kg)]), { num: [3], widths: [3, 2.5, 3, 1.5] });
    if ((p.sensitivity || []).length) {
      b.h2('Análisis de sensibilidad');
      b.table(['Variable', 'Variación', 'Δ kgCO₂e', 'Nuevo total', 'Δ %'], p.sensitivity.map((row) => {
        const src = p.sources.find((s) => s.id === row.sourceId);
        const r = window.Calc.sensitivityResult(p, lib, row, t);
        return [row.label ? `${row.label}\n${src ? src.description : '—'}` : `Factor de "${src ? src.description : '—'}"`, `${num(row.pct) > 0 ? '+' : ''}${fmtN(row.pct, 1)}%`, fmtK(r.delta), fmtK(r.total), fmtN(r.deltaPct, 2) + '%'];
      }), { num: [1, 2, 3, 4], widths: [3.5, 1.3, 1.6, 1.8, 1.3] });
      b.note('Cada variación afecta solo a la fuente indicada; el resto de los factores no se modifica.');
    }
    hotspotsSection(b, ctx);
    actionsSection(b, ctx);
    b.h2('Metodología y factores de emisión');
    b.para('Emisiones = dato de actividad asignado al lote × factor de emisión. Los factores de materias primas incluyen su producción aguas arriba; los factores de recortes representan solo su gestión, sin créditos por reciclaje. Los recortes ya contenidos en la materia prima no se vuelven a sumar.');
    b.note('Los factores de emisión utilizados se detallan en el Anexo B y cada cálculo en el Anexo A (memoria de cálculo).');
    b.h2('Exclusiones');
    exclusions(b, ctx);
    b.h2('Calidad e incertidumbre');
    quality(b, ctx, S.PRODUCT_PRINCIPLES);
    conclusions(b, ctx);
    closing(b, ctx);
    calcMemory(b, ctx);
    b.h2('Anexo B — Factores de emisión utilizados');
    factorsTable(b, ctx);
    return b.B;
  }

  // ------------------------------------------------------------
  // Huella hídrica (ISO 14046 + WFN)
  // ------------------------------------------------------------
  function waterModel(ctx) {
    const { project: p, client: c, t, lib } = ctx;
    const W = window.Water;
    const b = builder();
    const COL = { azul: 'Azul', verde: 'Verde', gris: 'Gris' };
    const intendedTxt = { internal: 'Gestión interna', public: 'Comunicación pública / reporte de sostenibilidad (GRI 303)', program: 'Programa voluntario', regulatory: 'Requisito regulatorio o de clientes' };
    header(b, ctx, `${d(c.name)} — Huella hídrica ${p.period.year}`);

    execSummary(b, ctx);
    b.h3('Indicadores clave');
    b.table(['Indicador', 'Valor'], [
      [`Huella de escasez de agua (AWARE)${t.isPartial ? ' — PARCIAL' : ''}`, `${fmtM(t.total)} m³ eq`],
      ['Agua azul consumida (directa + indirecta)', `${fmtM(t.blue)} m³`],
      ['Agua verde', `${fmtM(t.green)} m³`], ['Agua gris', `${fmtM(t.grey)} m³`],
      ['Extracción directa de agua (GRI 303-3)', `${fmtM(t.withdrawal)} m³`],
      ['Completitud', fmtN(t.completeness * 100, 0) + '%'], ['Incertidumbre combinada', '±' + fmtN(t.uncertainty, 1) + '%'],
    ], { num: [1] });

    intro(b, ctx);
    b.h2('Objetivo y alcance');
    b.kv([['Objetivo', d(p.purpose.objective)], ['Usuarios previstos', d(p.purpose.users)], ['Uso previsto', d(intendedTxt[p.purpose.intendedUse])],
      ['Período', `${d(p.period.start)} a ${d(p.period.end)}`], ['Verificación', verifTxt(p.purpose.verification) + (p.purpose.verifier ? ' — ' + p.purpose.verifier : '')],
      ['Límites', 'Agua directa de las instalaciones listadas (extracción, devolución, agua verde y efluentes) y agua indirecta de la cadena de suministro incluida en las fuentes (electricidad, combustibles, compras y otras).'],
      ['Tipo de evaluación', 'Huella de escasez de agua (ISO 14046) e inventario volumétrico por colores (WFN). No se evalúan los impactos de degradación de la calidad del agua (eutrofización, acidificación, ecotoxicidad).']]);

    b.h2('Instalaciones y cuencas');
    b.para('Cada instalación toma agua de una cuenca. El factor AWARE de esa cuenca expresa cuán escasa es el agua allí respecto del promedio mundial: 1 equivale al promedio, 0,1 a agua abundante y 100 a agua muy escasa.');
    b.table(['Instalación', 'Provincia', 'Cuenca', 'AWARE', 'Fuente del factor'], p.groups.map((g) => [d(g.name), d(g.province), d(g.basin), String(g.aware ?? '') !== '' ? fmtN(g.aware, 2) : '—', d(g.awareSource)]), { num: [3], widths: [2.4, 1.6, 2, 1, 3] });

    b.h2('Resultados');
    b.h3('Inventario volumétrico por color y origen');
    const vr = (k) => [fmtM(t[k].blue), fmtM(t[k].green), fmtM(t[k].grey), fmtM(t[k].blue + t[k].green + t[k].grey)];
    b.table(['Origen', 'Azul (m³)', 'Verde (m³)', 'Gris (m³)', 'Total (m³)'], [
      ['Directa (operativa)', ...vr('direct')], ['Indirecta (cadena de suministro)', ...vr('indirect')],
      [`Total${t.isPartial ? ' — PARCIAL' : ''}`, fmtM(t.blue), fmtM(t.green), fmtM(t.grey), fmtM(t.volumetric)],
    ], { num: [1, 2, 3, 4], total: 2, widths: [3.6, 1.6, 1.6, 1.6, 1.6] });
    b.note('Los colores responden a usos y efectos distintos: su suma es un indicador volumétrico de referencia, no un impacto.');
    b.h3('Huella de escasez de agua');
    b.table(['Origen', 'Agua azul (m³)', 'm³ eq', '%'], [
      ['Directa (operativa)', fmtM(t.direct.blue), fmtM(t.direct.scarcity), fmtN(pct(t.direct.scarcity, t.total), 1)],
      ['Indirecta (cadena de suministro)', fmtM(t.indirect.blue), fmtM(t.indirect.scarcity), fmtN(pct(t.indirect.scarcity, t.total), 1)],
      [`Total${t.isPartial ? ' — PARCIAL' : ''}`, fmtM(t.blue), fmtM(t.total), '100'],
    ], { num: [1, 2, 3], total: 2, widths: [4.4, 2, 2, 1.6] });
    b.h3('Indicadores de agua directa (GRI 303)');
    b.table(['Indicador', 'm³'], [['Extracción total de agua (303-3)', fmtM(t.withdrawal)], ['Vertido a la misma cuenca (303-4)', fmtM(t.returned)], ['Consumo de agua (303-5)', fmtM(t.direct.blue)]], { num: [1], widths: [8, 2] });
    b.h3('Por categoría');
    b.table(['Categoría', 'Origen', 'Color', 'm³', 'm³ eq'], W.CATEGORIES.filter((cat) => (t.byCatM3[cat.id] || 0) > 0).map((cat) => [cat.name, cat.kind === 'directa' ? 'Directa' : 'Indirecta', COL[cat.color], fmtM(t.byCatM3[cat.id]), cat.color === 'azul' ? fmtM(t.byCat[cat.id] || 0) : '—']),
      { num: [3, 4], widths: [3.8, 1.4, 1, 1.8, 2], empty: 'Sin fuentes calculadas.' });
    b.h3('Detalle por fuente');
    b.table(['Fuente', 'Instalación', 'Color', 'm³', 'AWARE', 'm³ eq', '±%'], t.rows.map((r) => [`${r.s.description}\n${r.cat.name}`, groupName(p, r.s.groupId), COL[r.color], fmtM(r.m3), r.aware ? fmtN(r.aware.value, 2) : '—', r.aware ? fmtM(r.kg) : '—', fmtN(r.u, 0)]),
      { num: [3, 4, 5, 6], widths: [3, 2, 0.9, 1.3, 1, 1.3, 0.6], empty: 'Sin fuentes calculadas.' });

    hotspotsSection(b, ctx);
    actionsSection(b, ctx);

    b.h2('Metodología');
    b.para({ text: 'Agua directa (azul). ', b: true }, 'Consumo = volumen extraído − volumen devuelto a la misma cuenca. El agua devuelta a otra cuenca, o evaporada, se considera consumida.');
    b.para({ text: 'Agua verde. ', b: true }, 'Lluvia evapotranspirada por la vegetación propia, estimada con la superficie, la precipitación efectiva y la evapotranspiración del cultivo.');
    b.para({ text: 'Agua gris. ', b: true }, 'Volumen = carga contaminante ÷ (concentración máxima admisible − concentración natural del receptor). Se calcula para el contaminante crítico, el que requiere más dilución (Water Footprint Assessment Manual, 2011).');
    b.para({ text: 'Agua indirecta. ', b: true }, 'Dato de actividad × factor de agua (litros consumidos por unidad), tomado de la biblioteca de factores del cliente con su fuente documentada.');
    b.para({ text: 'Huella de escasez. ', b: true }, 'Agua azul consumida × factor AWARE de la cuenca donde ocurre el consumo (ISO 14046, método AWARE de WULCA). El agua indirecta se pondera con el factor de la región donde se genera la energía o se fabrica el insumo. El agua verde y la gris no se ponderan por escasez y se informan aparte.');
    b.note('Los factores de agua y los factores AWARE utilizados se detallan en el Anexo B y cada cálculo en el Anexo A (memoria de cálculo).');

    b.h2('Limitaciones');
    b.para('Este estudio informa una huella de escasez de agua y un inventario volumétrico. No evalúa los impactos de degradación de la calidad del agua (eutrofización, acidificación, ecotoxicidad), por lo que, según ISO 14046, no constituye una huella hídrica integral y debe comunicarse como «huella de escasez de agua». Los factores AWARE tienen una incertidumbre alta y sus resultados no deben compararse entre organizaciones sin usar los mismos factores y límites.');

    b.h2('Exclusiones');
    exclusions(b, ctx);
    b.h2('Calidad e incertidumbre');
    quality(b, ctx, W.PRINCIPLES);
    conclusions(b, ctx);
    closing(b, ctx);

    b.h2('Anexo A — Memoria de cálculo');
    b.para('Detalle de cada cálculo, para reconstruir y verificar cada resultado (trazabilidad).');
    const memo = t.rows.map((r) => {
      const s = r.s;
      let dato = '', factor = '', calc = '';
      if (r.cat.method === 'volume') {
        const w = s.water || {};
        dato = r.color === 'verde' ? `${fmtN(w.withdrawal, 4)} ${Un.label(w.wUnit || 'm3')} evapotranspirados` : `Extracción ${fmtN(w.withdrawal, 4)} ${Un.label(w.wUnit || 'm3')}; devolución ${fmtN(w.returned || 0, 4)} ${Un.label(w.rUnit || 'm3')}${s.returnNote ? '\nDestino: ' + s.returnNote : ''}`;
        calc = r.color === 'verde' ? `${fmtM(r.m3)} m³ de agua verde` : `${fmtM(r.withdrawal)} − ${fmtM(r.returned)} = ${fmtM(r.m3)} m³`;
      } else if (r.cat.method === 'grey') {
        const g = s.grey || {};
        dato = `Carga de ${d(g.pollutant)}: ${fmtN(g.load, 4)} ${Un.label(g.loadUnit || 'kg')}`;
        factor = `Cmáx ${fmtN(g.cmax, 4)} mg/L; Cnat ${fmtN(g.cnat || 0, 4)} mg/L`;
        calc = `${fmtN(Un.convert(num(g.load), g.loadUnit || 'kg', 'kg'), 4)} kg × 1000 ÷ (${fmtN(g.cmax, 4)} − ${fmtN(g.cnat || 0, 4)}) = ${fmtM(r.m3)} m³`;
      } else {
        const f = r.factor;
        dato = `${fmtN(s.quantity, 4)} ${Un.label(s.unit)}`;
        if (f) {
          factor = `${f.code} = ${fmtN(f.value, 6)} L/${Un.label(f.activity_unit)}\n${d(f.source)}`;
          calc = `${fmtN(r.qtyConverted, 6)} ${Un.label(f.activity_unit)} × ${fmtN(f.value, 6)} L ÷ 1000 = ${fmtM(r.m3)} m³`;
        }
      }
      if (r.aware) {
        factor = [factor, `AWARE ${fmtN(r.aware.value, 2)} (${r.aware.from === 'fuente' ? 'de la fuente' : 'de la instalación'})${r.aware.source ? ' — ' + r.aware.source : ''}`].filter(Boolean).join('\n');
        calc += `\n${fmtM(r.m3)} m³ × ${fmtN(r.aware.value, 2)} = ${fmtM(r.kg)} m³ eq`;
      }
      const ev = [s.evidence ? `Evidencia: ${s.evidence}` : '', s.custodian ? `Responsable: ${s.custodian}` : ''].filter(Boolean).join(' · ');
      return [`${s.description}\n${r.cat.name} · ${COL[r.color]}`, `${dato}${ev ? '\n' + ev : ''}`, d(factor), calc, r.aware ? fmtM(r.kg) : '—'];
    });
    memo.push(['Total huella de escasez', '', '', '', fmtM(t.total)]);
    b.table(['Fuente', 'Dato', 'Factores', 'Cálculo', 'm³ eq'], memo, { num: [4], total: memo.length - 1, widths: [2.4, 2.4, 2.4, 2.6, 1] });
    const notes = p.sources.filter((s) => s.include === 'yes' && (s.assumptions || s.notes));
    if (notes.length) {
      b.h3('Supuestos y observaciones por fuente');
      b.table(['Fuente', 'Calidad / supuestos', 'Observaciones'], notes.map((s) => [s.description, d(s.assumptions), d(s.notes)]), { widths: [2.5, 4, 3.5] });
    }

    b.h2('Anexo B — Factores utilizados');
    b.h3('Factores de agua');
    b.table(['Factor', 'Valor', 'Fuente', 'Año'], t.factors.map((x) => [`${x.f.code} — ${x.f.name}`, `${fmtN(x.f.value, 6)} L/${Un.label(x.f.activity_unit)}`, d(x.f.source), d(x.f.year)]), { widths: [3.6, 2.2, 3.2, 1], empty: 'No se usaron factores de agua.' });
    b.h3('Factores AWARE');
    const aw = [];
    p.groups.forEach((g) => { if (String(g.aware ?? '') !== '') aw.push([`Instalación: ${g.name}`, d(g.basin), fmtN(g.aware, 2), d(g.awareSource)]); });
    t.rows.filter((r) => r.aware && r.aware.from === 'fuente').forEach((r) => aw.push([`Fuente: ${r.s.description}`, 'Región de origen', fmtN(r.aware.value, 2), d(r.aware.source)]));
    b.table(['Aplicado a', 'Cuenca o región', 'AWARE', 'Fuente'], aw, { num: [2], widths: [3.2, 2.2, 1, 3.6], empty: 'Sin factores AWARE.' });
    return b.B;
  }

  function typeModel(ctx) {
    if (ctx.project.type === 'hidrica') return waterModel(ctx);
    if (ctx.project.type === 'evento') return eventModel(ctx);
    if (ctx.project.type === 'producto') return productModel(ctx);
    return orgModel(ctx);
  }

  // ------------------------------------------------------------
  // Datos del documento: código, versión, emisor, fechas
  // ------------------------------------------------------------
  const TYPE_CODE = { organizacion: 'ORG', evento: 'EVE', producto: 'PRO', hidrica: 'ORG' };
  const DOC_TITLE = { organizacion: 'Informe de inventario de gases de efecto invernadero', evento: 'Informe de huella de carbono de evento', producto: 'Informe de huella de carbono de producto', hidrica: 'Informe de huella hídrica organizacional' };
  const fmtDate = (s) => new Date(s || Date.now()).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  function initials(name) {
    const words = String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\b(s\.?a\.?|s\.?r\.?l\.?|s\.?a\.?s\.?|spa|ltda)\b/gi, '').split(/[^A-Za-z0-9]+/).filter((w) => w.length > 1 && !/^(de|del|la|las|los|y|el)$/i.test(w));
    return (words.map((w) => w[0]).join('').toUpperCase() || 'CLI').slice(0, 4);
  }
  function issuerOf(ctx) {
    const i = ctx.issuer || {};
    return { company: i.company || 'Emisor', legalName: i.legalName || '', name: i.name || ctx.project.purpose.responsible || '', title: i.title || '', license: i.license || '', registry: i.registry || '', role: i.role || '',
      email: i.email || '', phone: i.phone || '', web: i.web || '', address: i.address || '', certifications: i.certifications || '', prefix: (i.prefix || i.company || 'DOC').replace(/\s+/g, '').toUpperCase().slice(0, 8) };
  }
  function docMeta(ctx) {
    const { project: p, client: c, draft, version } = ctx;
    const iss = issuerOf(ctx);
    const study = p.type === 'evento' ? d(p.event && p.event.name) : p.type === 'producto' ? d(p.product && p.product.name) : p.type === 'hidrica' ? `Huella hídrica ${p.period.year}` : `Inventario de GEI ${p.period.year}`;
    // Código único por huella: prefijo-HC-tipo-año-cliente-identificador corto de la huella
    const code = `${iss.prefix}-${p.type === 'hidrica' ? 'HH' : 'HC'}-${TYPE_CODE[p.type]}-${p.period.year || new Date().getFullYear()}-${initials(c.name)}${ctx.docId ? '-' + String(ctx.docId).replace(/[^a-z0-9]/gi, '').slice(0, 4).toUpperCase() : ''}`;
    return {
      title: DOC_TITLE[p.type], study, client: c.name, code, draft: !!draft,
      versionLabel: draft ? 'Borrador' : version ? `v${version}` : 'Sin emitir',
      status: draft ? 'Borrador — no apto para comunicación externa' : version ? 'Emitido' : 'Sin emitir',
      date: fmtDate(ctx.issuedAt), issuer: iss,
      description: S.FOOTPRINT_TYPES[p.type].norms,
    };
  }

  // ------------------------------------------------------------
  // Páginas especiales
  // ------------------------------------------------------------
  function docControl(b, ctx) {
    const m = docMeta(ctx);
    const p = ctx.project;
    const iss = m.issuer;
    b.h2('Control del documento');
    b.kv([['Documento', `${m.title}\n${m.study}`], ['Código', m.code], ['Versión', m.versionLabel], ['Estado', m.status], ['Fecha de emisión', m.date], ['Cliente', m.client],
      ['Elaborado por', [iss.name, [iss.title, iss.license, iss.registry].filter(Boolean).join(' · '), iss.company].filter(Boolean).join('\n')],
      ['Revisado por', d(p.report && p.report.reviewer)], ['Aprobado por (cliente)', d(p.report && p.report.approver)], ['Normas de referencia', S.FOOTPRINT_TYPES[p.type].norms]]);
    b.h3('Historial de versiones');
    const hist = (ctx.history || []).slice().sort((a, x) => a.version - x.version);
    const rows = hist.map((h) => [`v${h.version}`, fmtDate(h.date), d(h.note), h.total_kg != null ? `${fmtV(ctx, h.total_kg)} ${UL(ctx)}` : '—']);
    if (ctx.draft) rows.push(['Borrador', fmtDate(), 'Versión de trabajo, no emitida', `${fmtV(ctx, ctx.t.total)} ${UL(ctx)}`]);
    b.table(['Versión', 'Fecha', 'Descripción del cambio', 'Resultado'], rows, { num: [3], widths: [1.2, 1.6, 5, 2.2], empty: 'Sin versiones emitidas.' });
    b.note('Las versiones emitidas se conservan sin cambios en el sistema de gestión del emisor. Las copias impresas no son controladas.');
  }

  const GLOSSARY = {
    common: [
      ['GEI', 'Gas de efecto invernadero: CO₂, metano (CH₄), óxido nitroso (N₂O), hidrofluorocarbonos (HFC), perfluorocarbonos (PFC), SF₆ y NF₃.'],
      ['CO₂ equivalente (CO₂e)', 'Unidad que expresa el efecto de distintos gases sobre el clima como la cantidad de CO₂ que produciría el mismo calentamiento.'],
      ['PCG (GWP)', 'Potencial de calentamiento global: factor que convierte cada gas a CO₂e para un horizonte de 100 años, según el IPCC.'],
      ['Dato de actividad', 'Medida cuantitativa de la actividad que genera emisiones: kWh, m³, litros, toneladas, km, etc.'],
      ['Factor de emisión', 'Coeficiente que relaciona el dato de actividad con las emisiones (por ejemplo, kgCO₂e por m³ de gas).'],
      ['Aguas arriba / aguas abajo', 'Etapas previas o necesarias para operar (compras, fletes de insumos) / etapas posteriores ligadas a lo que se vende (distribución, uso, fin de vida).'],
      ['Hotspot (punto crítico)', 'Fuente que, ordenada de mayor a menor, forma parte del grupo que explica el 80% de las emisiones.'],
      ['Quick win', 'Medida de reducción de bajo esfuerzo y costo, aplicable en el corto plazo.'],
      ['Completitud', 'Porcentaje de las fuentes incluidas que están calculadas y validadas.'],
      ['Incertidumbre', 'Rango dentro del cual se espera que esté el valor real; se combina por propagación de errores (IPCC 2006).'],
      ['Trazabilidad', 'Capacidad de reconstruir cada resultado: dato, evidencia, factor, fuente del factor y decisiones tomadas.'],
      ['Verificación', 'Evaluación independiente de la declaración de GEI según ISO 14064-3, con aseguramiento limitado o razonable.'],
    ],
    organizacion: [
      ['Alcance 1', 'Emisiones directas de fuentes propias o controladas: combustión estacionaria y móvil, procesos y fugas.'],
      ['Alcance 2', 'Emisiones indirectas por la generación de la electricidad, el vapor, el calor o el frío adquiridos.'],
      ['Alcance 3', 'Otras emisiones indirectas de la cadena de valor, organizadas en 15 categorías.'],
      ['Categorías ISO 14064-1', '1 directas · 2 energía importada · 3 transporte · 4 productos que usa la organización · 5 uso de sus productos · 6 otras fuentes.'],
      ['Límite organizacional', 'Operaciones incluidas en el inventario según el enfoque de control operacional, control financiero o participación accionaria.'],
      ['Año base', 'Período de referencia contra el cual se comparan las emisiones de los años siguientes.'],
      ['Método de ubicación / mercado', 'Formas de calcular el Alcance 2: con el factor promedio de la red, o con los instrumentos contractuales del suministro.'],
    ],
    evento: [
      ['Componente', 'Bloque de actividades del evento (montaje, visitantes, catering, residuos, desmontaje) usado para ordenar las emisiones.'],
      ['Indicador por asistente', 'Huella total del evento dividida por la cantidad de asistentes.'],
      ['Escenario de reducción', 'Cálculo alternativo que estima la huella si se aplicara una medida (transporte compartido, cambio de menú, etc.).'],
      ['ISO 20121', 'Norma de sistemas de gestión de la sostenibilidad de eventos; no es un método de cálculo de emisiones.'],
      ['Vehículo·km / pasajero·km', 'Distancia recorrida por vehículo o por persona; no se mezclan sin ajustar el factor.'],
    ],
    producto: [
      ['Unidad declarada / funcional', 'Cantidad de producto a la que se refiere el resultado (por ejemplo, 1 caja terminada).'],
      ['Cuna a puerta', 'Límite del sistema que abarca desde la extracción de materias primas hasta que el producto sale de la planta.'],
      ['Asignación', 'Regla para repartir consumos compartidos entre productos o lotes (por masa, tiempo de máquina, etc.).'],
      ['Análisis de sensibilidad', 'Evaluación de cuánto cambia el resultado al variar un dato o un factor.'],
      ['Doble conteo', 'Contabilizar dos veces el mismo flujo (por ejemplo, recortes ya incluidos en la materia prima).'],
    ],
  };
  GLOSSARY.hidrica = [
    ['Agua azul', 'Agua superficial o subterránea (red, pozo, río, acequia) que se consume: se evapora, se incorpora a un producto o vuelve a otra cuenca.'],
    ['Agua verde', 'Lluvia almacenada en el suelo y evapotranspirada por la vegetación.'],
    ['Agua gris', 'Volumen de agua dulce necesario para asimilar una carga contaminante hasta los estándares de calidad del cuerpo receptor.'],
    ['Extracción, vertido y consumo', 'Agua que se toma, agua que se devuelve a la misma cuenca y la diferencia entre ambas (indicadores GRI 303-3, 303-4 y 303-5).'],
    ['AWARE', 'Método de escasez de agua de WULCA: compara el agua que queda disponible en una cuenca con el promedio mundial. Va de 0,1 a 100.'],
    ['Huella de escasez de agua', 'Agua azul consumida multiplicada por el factor AWARE de la cuenca donde se consume, en m³ equivalentes mundiales (ISO 14046).'],
    ['m³ equivalente mundial (m³ eq)', 'Volumen que tendría el mismo efecto sobre la disponibilidad de agua si se consumiera en una cuenca de escasez promedio.'],
    ['Agua directa / indirecta', 'Agua que usa la organización en sus instalaciones / agua consumida en la cadena de suministro (electricidad, combustibles, compras).'],
    ['Factor de agua', 'Litros de agua consumida por unidad de actividad (por ejemplo, L por kWh de la red eléctrica).'],
    ['Cuenca', 'Territorio que drena hacia un mismo río o acuífero; es la escala en la que se evalúa la escasez.'],
    ['Hotspot (punto crítico)', 'Fuente que, ordenada de mayor a menor, forma parte del grupo que explica el 80% de la huella de escasez.'],
    ['Quick win', 'Medida de bajo esfuerzo y costo, aplicable en el corto plazo.'],
    ['Completitud', 'Porcentaje de las fuentes incluidas que están calculadas y validadas.'],
    ['Incertidumbre', 'Rango dentro del cual se espera que esté el valor real; se combina por propagación de errores.'],
    ['Trazabilidad', 'Capacidad de reconstruir cada resultado: dato, evidencia, factor, fuente del factor y decisiones tomadas.'],
    ['Revisión crítica', 'Evaluación independiente del estudio según ISO 14046, recomendada antes de comunicar resultados al público.'],
  ];
  function glossary(b, ctx) {
    b.h2('Glosario');
    const terms = [...(isW(ctx) ? [] : GLOSSARY.common), ...(GLOSSARY[ctx.project.type] || [])].sort((a, x) => a[0].localeCompare(x[0], 'es'));
    b.table(['Término', 'Definición'], terms, { widths: [2.6, 7.4] });
  }

  function issuerPage(b, ctx) {
    const iss = issuerOf(ctx);
    b.h2('Datos del emisor y certificaciones');
    b.kv([['Empresa emisora', [iss.company, iss.legalName].filter(Boolean).join('\n')], ['Profesional responsable', d(iss.name)], ['Título', d(iss.title)], ['Matrícula profesional', d(iss.license)], ['Registro de consultor ambiental', d(iss.registry)], ['Función', d(iss.role)],
      ['Contacto', d([iss.email, iss.phone, iss.web].filter(Boolean).join(' · '))], ['Domicilio', d(iss.address)]]);
    const certs = String(iss.certifications || '').split(/\n/).map((x) => x.trim()).filter(Boolean);
    b.h3('Certificaciones, habilitaciones y formación');
    if (certs.length) b.table(['Certificación / habilitación'], certs.map((x) => [x]), { widths: [10] });
    else b.para('—');
    b.h3('Declaración de responsabilidad profesional');
    b.para(`Declaro que el presente informe fue elaborado bajo mi responsabilidad profesional, con la información provista por ${ctx.client.name} y los métodos descriptos en este documento. Los resultados dependen de la calidad y la integridad de los datos suministrados por el cliente.`);
    b.sign([d(iss.name), [iss.title, iss.license, iss.registry].filter(Boolean).join(' · ') + (iss.company ? `\n${iss.company}` : '')]);
  }

  function model(ctx) {
    const m = docMeta(ctx);
    const body = typeModel(ctx);
    const g = builder(); glossary(g, ctx);
    const all = [...body, ...g.B];
    // Numeración de capítulos (los anexos y el glosario no se numeran)
    let n = 0;
    all.forEach((x) => { if (x.t === 'h2' && !/^(Anexo|Glosario)/.test(x.text)) x.text = `${++n}. ${x.text}`; });
    const ctrl = builder(); docControl(ctrl, ctx);
    const iss = builder(); issuerPage(iss, ctx);
    return [
      { t: 'section', kind: 'cover' }, { t: 'cover', meta: m, ctx: { type: ctx.project.type, period: ctx.project.period, norms: m.description } },
      { t: 'section', kind: 'body' }, ...ctrl.B, { t: 'pagebreak' },
      { t: 'toc', items: all.filter((x) => x.t === 'h2').map((x) => x.text) }, { t: 'pagebreak' },
      ...all, { t: 'pagebreak' }, ...iss.B,
      { t: 'section', kind: 'back' }, { t: 'backcover', meta: m },
    ];
  }

  // ------------------------------------------------------------
  function toHtml(blocks) {
    const runs = (rs) => rs.map((r) => (r.b ? `<strong>${esc(r.text)}</strong>` : esc(r.text))).join('');
    const cell = (c) => { const [a, ...rest] = String(c).split('\n'); return esc(a) + (rest.length ? `<br><small class="muted">${esc(rest.join(' '))}</small>` : ''); };
    const body = blocks.map((b) => {
      switch (b.t) {
        case 'eyebrow': return `<div class="report-eyebrow">${esc(b.text)}</div>`;
        case 'h1': return `<h1>${esc(b.text)}</h1>`;
        case 'h2': return `<h2>${esc(b.text)}</h2>`;
        case 'h3': return `<h3>${esc(b.text)}</h3>`;
        case 'p': return `<p${b.muted ? ' class="muted small"' : ''}>${runs(b.runs)}</p>`;
        case 'alert': return `<div class="callout warn"><p><strong>${esc(b.text)}</strong></p></div>`;
        case 'kv': return `<dl>${b.rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v).replace(/\n/g, '<br>')}</dd>`).join('')}</dl>`;
        case 'sign': return `<p style="margin-top:40px">______________________________<br>${esc(b.lines[0])}<br><span class="muted">${esc(b.lines[1]).replace(/\n/g, '<br>')}</span></p>`;
        case 'pagebreak': return '<div class="page-break" aria-hidden="true"></div>';
        case 'section': return b.kind === 'cover' ? '' : '<div class="page-break" aria-hidden="true"></div>';
        case 'toc': return `<h2>Índice</h2><ol class="report-toc">${b.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`;
        case 'cover': {
          const m = b.meta;
          return `<div class="report-cover"><div class="cover-band"></div><div class="cover-issuer">${esc(m.issuer.company)}</div>
            <div class="report-eyebrow">${esc(m.title)}</div><div class="cover-title">${esc(m.study)}</div><div class="cover-client">${esc(m.client)}</div>
            ${m.draft ? '<div class="callout warn"><p><strong>BORRADOR — no apto para comunicación externa</strong></p></div>' : ''}
            <dl class="cover-meta"><dt>Código</dt><dd>${esc(m.code)}</dd><dt>Versión</dt><dd>${esc(m.versionLabel)}</dd><dt>Fecha de emisión</dt><dd>${esc(m.date)}</dd>
            <dt>Elaborado por</dt><dd>${esc([m.issuer.name, m.issuer.license].filter(Boolean).join(' · '))}<br>${esc(m.issuer.company)}</dd><dt>Normas</dt><dd>${esc(m.description)}</dd></dl></div>`;
        }
        case 'backcover': {
          const m = b.meta;
          return `<div class="report-back"><div class="cover-issuer">${esc(m.issuer.company)}</div><p>${esc([m.issuer.name, m.issuer.title, m.issuer.license].filter(Boolean).join(' · '))}</p>
            <p class="muted">${esc([m.issuer.email, m.issuer.phone, m.issuer.web].filter(Boolean).join(' · '))}</p>
            <p class="muted small">Documento ${esc(m.code)} · ${esc(m.versionLabel)}. Elaborado para uso de ${esc(String(m.client || '').replace(/\.$/, ''))}. Su reproducción total o parcial requiere autorización del cliente y del emisor.</p></div>`;
        }
        case 'table': {
          const n = (i) => ((b.num || []).includes(i) ? ' class="num"' : '');
          const rows = b.rows.length ? b.rows.map((r, ri) => `<tr${ri === b.total ? ' class="total"' : (b.sub || []).includes(ri) ? ' class="sub"' : ''}>${r.map((c, i) => `<td${n(i)}>${cell(c)}</td>`).join('')}</tr>`).join('')
            : `<tr><td colspan="${b.head.length}" class="muted">${esc(b.empty || 'Sin datos.')}</td></tr>`;
          return `<div class="table-wrap"><table><thead><tr>${b.head.map((h, i) => `<th${n(i)}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
        }
        default: return '';
      }
    }).join('\n');
    return body;
  }

  // ------------------------------------------------------------
  const DOCX_URL = 'https://cdn.jsdelivr.net/npm/docx@9.5.1/dist/index.iife.js';
  function loadDocx() {
    if (window.docx) return Promise.resolve(window.docx);
    if (loadDocx.p) return loadDocx.p;
    loadDocx.p = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = DOCX_URL;
      s.onload = () => (window.docx ? resolve(window.docx) : reject(new Error('La librería de Word no se inicializó.')));
      s.onerror = () => { loadDocx.p = null; reject(new Error('No se pudo descargar la librería de Word. Revisá tu conexión.')); };
      document.head.appendChild(s);
    });
    return loadDocx.p;
  }

  async function toDocxBlob(blocks) {
    const D = await loadDocx();
    const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, ShadingType, Footer, Header, PageNumber, TableOfContents, PageBreak, VerticalAlign } = D;
    const GREEN = '1F7A5A', DARK = '165C43', MUTED = '5D6B64', LINE = 'D5DBD3';
    const PAGE_W = 11906, PAGE_H = 16838, MARGIN = 1134, CW = PAGE_W - 2 * MARGIN;
    const border = { style: BorderStyle.SINGLE, size: 4, color: LINE };
    const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
    const noBorders = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };
    const meta = (blocks.find((b) => b.t === 'cover') || {}).meta || { issuer: {} };
    const iss = meta.issuer || {};
    const tagline = iss.legalName || 'Consultoría ambiental';
    const paras = (text, o = {}) => String(text ?? '').split('\n').map((line, i) => new Paragraph({
      alignment: o.right ? AlignmentType.RIGHT : o.center ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { before: o.tight ? 0 : 40, after: o.tight ? 0 : 40 },
      children: [new TextRun({ text: line, bold: !!o.bold || (i > 0 && /^(HOTSPOT|QUICK WIN)$/.test(line)), size: o.size || (i > 0 ? 16 : 18), color: o.color || (i > 0 ? (/^HOTSPOT$/.test(line) ? 'B3261E' : /^QUICK WIN$/.test(line) ? GREEN : MUTED) : undefined) })],
    }));
    const widths = (b) => { const w = b.widths || b.head.map(() => 1); const s = w.reduce((a, x) => a + x, 0); return w.map((x) => Math.round((x / s) * CW)); };
    const table = (b) => {
      const cols = widths(b);
      const right = (i) => (b.num || []).includes(i);
      const head = new TableRow({ tableHeader: true, children: b.head.map((h, i) => new TableCell({ width: { size: cols[i], type: WidthType.DXA }, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'E3F1EA' }, margins: { left: 90, right: 90 }, children: paras(h, { bold: true, right: right(i), color: DARK }) })) });
      const rows = b.rows.length ? b.rows.map((r, ri) => new TableRow({ children: r.map((c, i) => new TableCell({
        width: { size: cols[i], type: WidthType.DXA }, margins: { left: 90, right: 90 },
        shading: ri === b.total ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F0F2EE' } : undefined,
        children: paras(c, { right: right(i), bold: ri === b.total, color: (b.sub || []).includes(ri) ? MUTED : undefined }) })) }))
        : [new TableRow({ children: [new TableCell({ columnSpan: b.head.length, width: { size: CW, type: WidthType.DXA }, children: paras(b.empty || 'Sin datos.', { color: MUTED }) })] })];
      return new Table({ width: { size: CW, type: WidthType.DXA }, columnWidths: cols, rows: [head, ...rows], borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border } });
    };
    const kv = (rows, w0 = 0.3) => {
      const c0 = Math.round(CW * w0), cols = [c0, CW - c0];
      return new Table({ width: { size: CW, type: WidthType.DXA }, columnWidths: cols, borders: { top: none, bottom: none, left: none, right: none, insideVertical: none, insideHorizontal: border },
        rows: rows.map(([k, v]) => new TableRow({ children: [new TableCell({ width: { size: cols[0], type: WidthType.DXA }, children: paras(k, { color: MUTED }) }), new TableCell({ width: { size: cols[1], type: WidthType.DXA }, children: paras(v) })] })) });
    };
    const gap = (after = 120) => new Paragraph({ spacing: { after }, children: [] });
    const band = (fill, h = 120) => new Paragraph({ shading: { type: ShadingType.CLEAR, color: 'auto', fill }, spacing: { before: 0, after: 0, line: h, lineRule: 'exact' }, children: [new TextRun({ text: ' ', size: 2 })] });

    // ---------- Membrete superior e inferior ----------
    const hcols = [Math.round(CW * 0.26), Math.round(CW * 0.48), CW - Math.round(CW * 0.26) - Math.round(CW * 0.48)];
    const smallRun = (text, o = {}) => new TextRun({ text, size: o.size || 14, bold: !!o.bold, color: o.color || MUTED });
    const header = new Header({ children: [
      new Table({ width: { size: CW, type: WidthType.DXA }, columnWidths: hcols, borders: { ...noBorders, bottom: { style: BorderStyle.SINGLE, size: 8, color: GREEN } },
        rows: [new TableRow({ children: [
          new TableCell({ width: { size: hcols[0], type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER, children: [
            new Paragraph({ children: [new TextRun({ text: iss.company || '', bold: true, size: 26, color: GREEN })] }),
            new Paragraph({ children: [smallRun(tagline)] })] }),
          new TableCell({ width: { size: hcols[1], type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER, children: [
            new Paragraph({ alignment: AlignmentType.CENTER, children: [smallRun(meta.title || '', { bold: true, color: '1B2420', size: 15 })] }),
            new Paragraph({ alignment: AlignmentType.CENTER, children: [smallRun(`${meta.study || ''} · ${meta.client || ''}`)] })] }),
          new TableCell({ width: { size: hcols[2], type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER, children: [
            new Paragraph({ alignment: AlignmentType.RIGHT, children: [smallRun('Código: ', { bold: true }), smallRun(meta.code || '')] }),
            new Paragraph({ alignment: AlignmentType.RIGHT, children: [smallRun('Versión: ', { bold: true }), smallRun(meta.versionLabel || '', { color: meta.draft ? '9A6400' : MUTED, bold: !!meta.draft })] }),
            new Paragraph({ alignment: AlignmentType.RIGHT, children: [smallRun('Fecha: ', { bold: true }), smallRun(meta.date || '')] })] }),
        ] })] }),
      new Paragraph({ spacing: { after: 60 }, children: [] }),
    ] });
    const fcols = [Math.round(CW * 0.4), Math.round(CW * 0.2), CW - Math.round(CW * 0.4) - Math.round(CW * 0.2)];
    const footer = new Footer({ children: [
      new Table({ width: { size: CW, type: WidthType.DXA }, columnWidths: fcols, borders: { ...noBorders, top: { style: BorderStyle.SINGLE, size: 6, color: LINE } },
        rows: [new TableRow({ children: [
          new TableCell({ width: { size: fcols[0], type: WidthType.DXA }, children: [
            new Paragraph({ children: [smallRun(iss.company || '', { bold: true, color: GREEN })] }),
            new Paragraph({ children: [smallRun(`Elaboró: ${[iss.name, iss.license, iss.registry].filter(Boolean).join(' · ')}`)] })] }),
          new TableCell({ width: { size: fcols[1], type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER, children: [
            new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ size: 16, color: '1B2420', bold: true, children: ['Página ', PageNumber.CURRENT, ' de ', PageNumber.TOTAL_PAGES] })] })] }),
          new TableCell({ width: { size: fcols[2], type: WidthType.DXA }, children: [
            new Paragraph({ alignment: AlignmentType.RIGHT, children: [smallRun(`Confidencial · Preparado para ${meta.client || ''}`)] }),
            new Paragraph({ alignment: AlignmentType.RIGHT, children: [smallRun('Copia impresa no controlada')] })] }),
        ] })] }),
    ] });
    const emptyHeader = new Header({ children: [new Paragraph({ children: [] })] });
    const emptyFooter = new Footer({ children: [new Paragraph({ children: [] })] });

    // ---------- Portadas ----------
    const coverChildren = (m) => [
      band(GREEN, 360), gap(600),
      new Paragraph({ children: [new TextRun({ text: iss.company || '', bold: true, size: 44, color: GREEN })] }),
      new Paragraph({ spacing: { after: 1400 }, children: [new TextRun({ text: tagline, size: 22, color: MUTED })] }),
      new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: (m.title || '').toUpperCase(), bold: true, size: 20, color: GREEN, characterSpacing: 30 })] }),
      new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: m.study || '', bold: true, size: 56, color: '1B2420' })] }),
      new Paragraph({ spacing: { after: 600 }, children: [new TextRun({ text: m.client || '', size: 36, color: DARK })] }),
      ...(m.draft ? [new Paragraph({ spacing: { after: 300 }, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'FFF4DC' }, children: [new TextRun({ text: 'BORRADOR — no apto para comunicación externa', bold: true, color: '7A4F00' })] })] : []),
      kv([['Código del documento', m.code], ['Versión', m.versionLabel], ['Fecha de emisión', m.date], ['Elaborado por', [iss.name, [iss.title, iss.license, iss.registry].filter(Boolean).join(' · '), iss.company].filter(Boolean).join('\n')], ['Normas de referencia', m.description]], 0.32),
      gap(1600), band(GREEN, 120),
    ];
    const backChildren = (m) => [
      gap(4200),
      new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: iss.company || '', bold: true, size: 56, color: GREEN })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 400 }, children: [new TextRun({ text: tagline, size: 22, color: MUTED })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: [iss.name, iss.title].filter(Boolean).join(' · '), size: 22 })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: [iss.license, iss.registry].filter(Boolean).join(' · '), size: 20, color: MUTED })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 200 }, children: [new TextRun({ text: [iss.email, iss.phone, iss.web].filter(Boolean).join('   ·   '), size: 18, color: MUTED })] }),
      ...(iss.address ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: iss.address, size: 18, color: MUTED })] })] : []),
      gap(3000), band(GREEN, 120),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 160 }, children: [new TextRun({ text: `Documento ${m.code} · ${m.versionLabel} · ${m.date}. Elaborado para uso de ${String(m.client || '').replace(/\.$/, '')}. Su reproducción total o parcial requiere autorización del cliente y del emisor.`, size: 15, color: MUTED })] }),
    ];

    // ---------- Cuerpo ----------
    const sections = [];
    let cur = null;
    const startSection = (kind) => { cur = { kind, children: [] }; sections.push(cur); };
    blocks.forEach((b) => {
      if (b.t === 'section') { startSection(b.kind); return; }
      if (!cur) startSection('body');
      const ch = cur.children;
      switch (b.t) {
        case 'cover': ch.push(...coverChildren(b.meta)); break;
        case 'backcover': ch.push(...backChildren(b.meta)); break;
        case 'toc': ch.push(new Paragraph({ spacing: { before: 120, after: 240 }, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: LINE, space: 4 } }, children: [new TextRun({ text: 'Índice', bold: true, size: 28, color: GREEN })] }), new TableOfContents('Índice', { hyperlink: true, headingStyleRange: '1-1' }),
          new Paragraph({ spacing: { before: 200 }, children: [new TextRun({ text: 'Si el índice aparece vacío, hacé clic derecho sobre él y elegí "Actualizar campos".', size: 15, color: MUTED, italics: true })] })); break;
        case 'pagebreak': ch.push(new Paragraph({ children: [new PageBreak()] })); break;
        case 'eyebrow': ch.push(new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: b.text.toUpperCase(), bold: true, color: GREEN, size: 17, characterSpacing: 20 })] })); break;
        case 'h1': ch.push(new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(b.text)] })); break;
        case 'h2': ch.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(b.text)] })); break;
        case 'h3': ch.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(b.text)] })); break;
        case 'p': ch.push(new Paragraph({ spacing: { after: 120 }, children: b.runs.map((r) => new TextRun({ text: r.text, bold: !!r.b, color: b.muted ? MUTED : undefined, size: b.muted ? 18 : undefined })) })); break;
        case 'alert': ch.push(new Paragraph({ spacing: { before: 120, after: 160 }, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'FFF4DC' }, border: { left: { style: BorderStyle.SINGLE, size: 18, color: '9A6400', space: 6 } }, children: [new TextRun({ text: b.text, bold: true, color: '7A4F00' })] })); break;
        case 'kv': ch.push(kv(b.rows), gap()); break;
        case 'table': ch.push(table(b), gap()); break;
        case 'sign': ch.push(new Paragraph({ spacing: { before: 720 }, children: [new TextRun('______________________________')] }), new Paragraph({ children: [new TextRun(b.lines[0])] }), ...String(b.lines[1] || '').split('\n').map((l) => new Paragraph({ children: [new TextRun({ text: l, color: MUTED })] }))); break;
        default: break;
      }
    });
    const pageProps = { page: { size: { width: PAGE_W, height: PAGE_H }, margin: { top: 1700, bottom: 1400, left: MARGIN, right: MARGIN, header: 500, footer: 450 } } };
    const coverProps = { page: { size: { width: PAGE_W, height: PAGE_H }, margin: { top: 0, bottom: 800, left: MARGIN, right: MARGIN, header: 0, footer: 0 } } };
    const doc = new Document({
      creator: iss.company || 'Huella de Carbono', title: `${meta.title} — ${meta.client}`, description: meta.description,
      features: { updateFields: true },
      styles: { default: {
        document: { run: { font: 'Calibri', size: 21 }, paragraph: { spacing: { line: 276 } } },
        title: { run: { font: 'Calibri', size: 40, bold: true, color: '1B2420' }, paragraph: { spacing: { after: 120 } } },
        heading1: { run: { font: 'Calibri', size: 28, bold: true, color: GREEN }, paragraph: { spacing: { before: 360, after: 140 }, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: LINE, space: 4 } } } },
        heading2: { run: { font: 'Calibri', size: 23, bold: true, color: '1B2420' }, paragraph: { spacing: { before: 240, after: 100 } } },
      } },
      sections: sections.map((s) => (s.kind === 'body'
        ? { properties: pageProps, headers: { default: header }, footers: { default: footer }, children: s.children }
        : { properties: coverProps, headers: { default: emptyHeader }, footers: { default: emptyFooter }, children: s.children })),
    });
    return Packer.toBlob(doc);
  }

  return { model, toHtml, toDocxBlob, loadDocx, docMeta };
})();
