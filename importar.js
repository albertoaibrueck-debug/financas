/* Importador de fatura de cartão (Excel do banco) — Finanças do Casal
 * Lê a planilha da fatura (formato do Itaú: Data | Lançamento | Parcelamento | Valor | ...),
 * sugere a categoria de cada gasto e separa o que já está lançado no app.
 * Só roda no aparelho: o arquivo da fatura não é enviado para lugar nenhum além da planilha do casal. */
(function (raiz) {
  'use strict';

  const pad = n => String(n).padStart(2, '0');
  const r2 = v => Math.round(v * 100) / 100;
  const num = v => { const n = Number(v); return isFinite(n) ? n : 0; };
  const semAcento = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const norm = s => semAcento(s).toLowerCase().replace(/\s+/g, ' ').trim();

  function addMeses(data, n) {
    let [y, m, d] = data.split('-').map(Number);
    m += n; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
    const dm = new Date(y, m, 0).getDate();
    return y + '-' + pad(m) + '-' + pad(Math.min(d, dm));
  }
  const diasEntre = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000);

  // Data da planilha: número de série do Excel, texto dd/mm/aaaa ou aaaa-mm-dd
  function paraISO(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number' && v > 20000 && v < 80000) {
      const d = new Date(Math.round((v - 25569) * 86400000));
      return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
    }
    if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + pad(m[2]) + '-' + pad(m[1]); }
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[1] + '-' + m[2] + '-' + m[3] : '';
  }
  function paraValor(v) {
    if (typeof v === 'number') return r2(v);
    let s = String(v == null ? '' : v).replace(/[^\d.,-]/g, '');
    if (!s) return NaN;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    return r2(Number(s));
  }

  // "FESTVAL JUVEVECURITIBABR" -> "Festval Juveve"
  const CIDADES = ['curitiba', 'colombo', 'pinhais', 'araucaria', 'sao jose dos pinhais', 'sao jose do', 'sao jose', 'campo largo',
    'fazenda rio grande', 'almirante tamandare', 'piraquara', 'quatro barras', 'campina grande do sul', 'sao paulo', 'rio de janeiro',
    'novo hamburgo', 'porto alegre', 'florianopolis', 'joinville', 'blumenau', 'belo horizonte', 'barueri', 'osasco', 'cabreuva',
    'lambari', 'londrina', 'maringa', 'ponta grossa', 'cascavel', 'paranagua', 'guarulhos', 'campinas', 'santo andre', 'sao bernardo',
    'brasilia', 'salvador', 'recife', 'fortaleza', 'goiania', 'jundiai', 'sorocaba', 'itajai', 'balneario camboriu', 'extrema', 'cajamar', 'embu'];
  function limparDesc(bruto) {
    let s = String(bruto || '').replace(/\s+/g, ' ').trim();
    if (/[a-z]BR$/i.test(s) && s.length > 4) s = s.slice(0, -2).trim();
    const n = semAcento(s).toLowerCase();
    for (const c of CIDADES) {
      if (n.endsWith(c) && n.length > c.length + 2) { s = s.slice(0, s.length - c.length).trim(); break; }
    }
    s = s.replace(/^(paygo|pg|htm|ec|pag|mp|iz|sumup|pagseguro|ton|ebn|dl|mercpago)\s*\*\s*/i, '').replace(/\s*\*\s*/g, ' ').replace(/\s+/g, ' ').trim();
    const titulo = s.toLowerCase().replace(/(^|[\s(/-])([a-zà-ú])/g, (m, a, b) => a + b.toUpperCase());
    return titulo || String(bruto || '').trim();
  }
  // Chave para lembrar a categoria do mesmo estabelecimento
  const chaveDesc = d => norm(limparDesc(d)).replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(w => w.length > 1).slice(0, 2).join(' ');

  // Regras simples pelo nome do estabelecimento (a ordem importa)
  const REGRAS = [
    ['DELIVERY', /ifood|rappi|uber ?eats|ze ?delivery|aiqfome|delivery|james ?deliv/],
    ['CONTAS', /posto|combust|ipiranga|petrobras|\bshell\b|\bbr mania|\bnet\b|internet|telefon|\bvivo\b|\bclaro\b|\btim\b|copel|sanepar|compagas|netflix|spotify|prime ?video|disney|\bhbo|youtube|google ?(one|play|storage)|apple\.com|icloud|farmac|drogar|panvel|\braia|nissei|pague ?menos|\buber\b|\b99 ?(app|pop)|estacion|pedagio|seguro|academia|smartfit|smart fit|unimed|dentist|clinica|laborat|condominio|aluguel|faculdade|puc ?pr|mensalidade/],
    ['MERCADO', /festval|super ?beal|supermerc|mercad|atacad|assai|armazem|condor|muffato|carrefour|angeloni|hortifr|sacolao|acougue|padaria|panific|bakery|bonin|zas venda|oba ?horti|swift|natural da terra|max ?atacad/],
    ['SAIDAS', /restaur|espetinho|churro|bodega|bento|lanch|burger|hamburg|pizzar|\bbar\b|boteco|cafe\b|cafeteria|coffee|sorvet|acai|cinema|cinemark|shopping|dz7|batata|food|ingresso|teatro|\bshow|cervej|chopp|pastel|sushi|temaki|churrasc|grill|cantina|doceria|confeitar|taisho|outback|madero|mc ?donald|burger ?king|subway|kfc|starbucks/],
    ['PRESENTE', /presente|floricult|\bflores\b|cestas? de/]
  ];
  const CAT_NOME = { SAIDAS: 'SAÍDAS' };
  function categoriaPorRegra(desc) {
    const n = norm(limparDesc(desc));
    for (const [cat, re] of REGRAS) if (re.test(n)) return CAT_NOME[cat] || cat;
    return 'EXTRAS';
  }
  // memoria: { chave: categoria } (escolhas feitas na importação); lancamentos: histórico do app
  function sugerirCategoria(desc, memoria, lancamentos, cats) {
    const k = chaveDesc(desc);
    if (k && memoria && memoria[k]) return memoria[k];
    if (k && lancamentos) {
      const igual = lancamentos.filter(l => l.Tipo === 'Despesa' && l.Categoria && chaveDesc(l.Descricao) === k)
        .sort((a, b) => String(b.DataLancamento).localeCompare(String(a.DataLancamento)))[0];
      if (igual && (!cats || cats.includes(igual.Categoria))) return igual.Categoria;
    }
    return categoriaPorRegra(desc);
  }

  // rows = matriz de células (XLSX.utils.sheet_to_json(ws, { header: 1, raw: true }))
  function lerLinhas(rows) {
    const cel = (r, c) => (rows[r] || [])[c];
    let h = -1, col = {};
    for (let r = 0; r < Math.min(rows.length, 80) && h < 0; r++) {
      const linha = (rows[r] || []).map(norm);
      const iData = linha.findIndex(x => x === 'data' || x === 'data da compra' || x === 'data compra');
      const iDesc = linha.findIndex(x => /^(lancamento|descricao|estabelecimento|historico)/.test(x));
      const iVal = linha.findIndex(x => /^valor/.test(x));
      if (iData >= 0 && iDesc >= 0 && iVal >= 0) {
        h = r;
        col = { data: iData, desc: iDesc, valor: iVal, parc: linha.findIndex(x => /^parcel/.test(x)), nome: linha.findIndex(x => x === 'nome' || x === 'portador'), final: linha.findIndex(x => /final/.test(x)) };
      }
    }
    if (h < 0) return null;
    // cabeçalho do Itaú: "Vencimento" com a data logo abaixo; "fechamento, em dd/mm/aaaa" no aviso
    let vencimento = '', fechamento = '', titulo = '', total = NaN;
    for (let r = 0; r < h; r++) {
      (rows[r] || []).forEach((v, c) => {
        const n = norm(v);
        if (n === 'vencimento' && !vencimento) { for (let k = r + 1; k < h + 1 && !vencimento; k++) vencimento = paraISO(cel(k, c)); }
        if (/^valor/.test(n) && isNaN(total)) { for (let k = r + 1; k < h + 1 && isNaN(total); k++) { const t = cel(k, c); if (t !== null && t !== undefined && t !== '') total = paraValor(t); } }
        if (/^fatura/.test(n) && !titulo) titulo = String(v).trim();
        const f = n.match(/fechamento[^0-9]{0,20}(\d{1,2}\/\d{1,2}\/\d{4})/);
        if (f && !fechamento) fechamento = paraISO(f[1]);
      });
    }
    const itens = [], ignorados = [];
    for (let r = h + 1; r < rows.length; r++) {
      const bruto = String(cel(r, col.desc) == null ? '' : cel(r, col.desc)).trim();
      const data = paraISO(cel(r, col.data)), valor = paraValor(cel(r, col.valor));
      if (!bruto && !data) continue;
      if (!data || isNaN(valor) || !bruto) { if (bruto && !/^subtotal|^total/i.test(bruto)) ignorados.push({ desc: bruto, valor, motivo: 'sem data' }); continue; }
      if (valor === 0) continue;
      if (valor < 0 && /pagamento|pgto|pagto/i.test(semAcento(bruto))) { ignorados.push({ desc: bruto, valor, motivo: 'pagamento da fatura anterior' }); continue; }
      const p = String(col.parc >= 0 && cel(r, col.parc) != null ? cel(r, col.parc) : '').match(/(\d+)\s*(?:de|\/)\s*(\d+)/i)
        || bruto.match(/\b(\d{1,2})\/(\d{1,2})\s*$/);
      const pAtual = p ? num(p[1]) : 0, pTotal = p ? num(p[2]) : 0;
      itens.push({
        linha: r + 1, data, bruto, valor,
        pAtual: pTotal > 1 ? pAtual : 0, pTotal: pTotal > 1 ? pTotal : 0,
        nome: col.nome >= 0 ? String(cel(r, col.nome) || '').trim() : '',
        final: col.final >= 0 ? String(cel(r, col.final) || '').replace(/\D/g, '') : ''
      });
    }
    return { titulo, vencimento, fechamento, total, itens, ignorados };
  }

  // XLSX = biblioteca SheetJS; dados = ArrayBuffer do arquivo
  function lerFatura(XLSX, dados) {
    const wb = XLSX.read(dados, { type: 'array', raw: false, cellDates: false });
    for (const nome of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null, blankrows: true });
      const f = lerLinhas(rows);
      if (f && f.itens.length + f.ignorados.length) { if (!f.titulo) f.titulo = nome; return f; }
    }
    throw new Error('Não encontrei a lista de lançamentos nesse arquivo. Use o Excel da fatura do cartão (colunas Data, Lançamento e Valor).');
  }

  // Separa o que é novo do que já está no app.
  // op = { metodo, vencimento, lancamentos, memoria, cats, quem }
  function planejar(fatura, op) {
    const L = (op.lancamentos || []).filter(l => l.Tipo === 'Despesa');
    const usados = new Set();
    const mesVenc = String(op.vencimento || '').slice(0, 7);
    const quemDe = it => /marjory/i.test(it.nome) ? 'Marjory' : /alberto/i.test(it.nome) ? 'Alberto' : (op.quem || '');
    const perto = (a, b, tol) => Math.abs(Math.abs(num(a)) - Math.abs(num(b))) <= tol;
    const achar = fn => { const x = L.find(l => !usados.has(l.ID) && fn(l)); if (x) usados.add(x.ID); return x; };
    const ordem = fatura.itens.slice().sort((a, b) => (b.pTotal > 1) - (a.pTotal > 1));   // parcelas primeiro
    const plano = new Map();
    ordem.forEach(it => {
      let status = 'novo', match = null;
      if (it.pTotal > 1) {
        const mesmaParc = l => num(l.ParcelaTotal) === it.pTotal && num(l.ParcelaAtual) === it.pAtual && perto(l.Valor, it.valor, 0.05);
        match = achar(l => l.Metodo === op.metodo && mesmaParc(l) && String(l.DataPagamento).slice(0, 7) === mesVenc)
          || achar(l => l.Metodo === op.metodo && mesmaParc(l));
        if (match) status = 'lancado';
        else { match = achar(l => mesmaParc(l)); if (match) status = 'talvez'; }
      } else {
        match = achar(l => l.Metodo === op.metodo && !(num(l.ParcelaTotal) > 1) && l.DataLancamento === it.data && perto(l.Valor, it.valor, 0.009));
        if (match) status = 'lancado';
        else {
          match = achar(l => !(num(l.ParcelaTotal) > 1) && perto(l.Valor, it.valor, 0.009) && l.DataLancamento && Math.abs(diasEntre(l.DataLancamento, it.data)) <= 4);
          if (match) status = 'talvez';
        }
      }
      // parcelas seguintes que ainda não existem no app
      const futuras = [];
      if (it.pTotal > 1) {
        for (let j = it.pAtual + 1; j <= it.pTotal; j++) {
          const existe = L.some(l => num(l.ParcelaTotal) === it.pTotal && num(l.ParcelaAtual) === j && perto(l.Valor, it.valor, 0.05) && (l.Metodo === op.metodo || (match && l.Descricao === match.Descricao)));
          if (!existe) futuras.push(j);
        }
      }
      plano.set(it, {
        it, status, marcado: status === 'novo',
        match: match ? { desc: match.Descricao || match.Categoria, data: match.DataLancamento, valor: num(match.Valor), metodo: match.Metodo } : null,
        desc: limparDesc(it.bruto), cat: sugerirCategoria(it.bruto, op.memoria, op.lancamentos, op.cats),
        reembolso: it.valor < 0, quem: quemDe(it), futuras
      });
    });
    return fatura.itens.map(it => plano.get(it));
  }

  // Operações para o backend (op 'upsert' na aba Lancamentos)
  function montarOps(plano, op) {
    const ops = [];
    let seq = 0;
    const id = () => (op.novoId ? op.novoId() : Date.now().toString(36) + Math.random().toString(36).slice(2, 7)) + 'f' + (seq++);
    plano.filter(p => p.marcado).forEach(p => {
      const base = { Tipo: 'Despesa', Descricao: (p.desc || '').slice(0, 80), Categoria: p.cat, Metodo: op.metodo, DataLancamento: p.it.data, CriadoPor: p.quem || op.quem || '' };
      ops.push({ op: 'upsert', sheet: 'Lancamentos', row: Object.assign({}, base, { ID: id(), Valor: p.it.valor, DataPagamento: op.vencimento, ParcelaAtual: p.it.pTotal > 1 ? p.it.pAtual : '', ParcelaTotal: p.it.pTotal > 1 ? p.it.pTotal : '' }) });
      if (op.proximas && p.it.pTotal > 1) {
        p.futuras.forEach(j => ops.push({ op: 'upsert', sheet: 'Lancamentos', row: Object.assign({}, base, { ID: id(), Valor: p.it.valor, DataPagamento: addMeses(op.vencimento, j - p.it.pAtual), ParcelaAtual: j, ParcelaTotal: p.it.pTotal }) }));
      }
    });
    return ops;
  }

  const API = { paraISO, paraValor, limparDesc, chaveDesc, categoriaPorRegra, sugerirCategoria, lerLinhas, lerFatura, planejar, montarOps, addMeses };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else raiz.Importador = API;
})(typeof self !== 'undefined' ? self : this);
