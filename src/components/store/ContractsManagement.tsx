import { useEffect, useMemo, useState } from 'react';
import { db } from '../../utils/firebaseClient';
import { collection, deleteDoc, doc, getDocs, orderBy, query, updateDoc, writeBatch, setDoc } from 'firebase/firestore';
import { ChevronDown, ChevronUp, CheckCircle, Clock, FileText, Loader, Mail, MapPin, Phone, Settings, Trash2, User, DollarSign, Link as LinkIcon, Calendar, Pencil } from 'lucide-react';
import { fetchPackages, DBPackage } from '../../utils/packagesService';

interface PipelineStatus {
  backup?: boolean;
  editingPhotos?: boolean;
  photosDelivered?: boolean;
  editingVideo?: boolean;
  videoDelivered?: boolean;
}

interface ContractItem {
  id: string;
  clientName: string;
  clientEmail: string;
  eventType?: string;
  eventDate?: string;
  contractDate?: string;
  totalAmount?: number;
  travelFee?: number;
  paymentMethod?: string;
  depositPaid?: boolean;
  finalPaymentPaid?: boolean;
  eventCompleted?: boolean;
  services?: any[];
  storeItems?: any[];
  message?: string;
  createdAt?: string;
  pdfUrl?: string;
  pipeline?: PipelineStatus;
  formSnapshot?: any;
}

const ContractsManagement = () => {
  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'completed' | 'pending'>('all');
  const [editing, setEditing] = useState<ContractItem | null>(null);
  const [editForm, setEditForm] = useState<any>({});
  const [pipelineOpen, setPipelineOpen] = useState<Record<string, boolean>>({});
  const [importOpen, setImportOpen] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [allPackages, setAllPackages] = useState<DBPackage[]>([]);

  const fetchContracts = async () => {
    setLoading(true);
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setContracts([]);
        return;
      }
      let items: ContractItem[] = [];
      try {
        const snap = await getDocs(query(collection(db, 'contracts'), orderBy('createdAt', 'desc')));
        items = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
      } catch (_) {
        try {
          const snap = await getDocs(collection(db, 'contracts'));
          items = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
          items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        } catch (e) {
          console.warn('No se pudieron cargar los contratos', e);
          items = [];
        }
      }
      setContracts(items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchContracts(); }, []);
  useEffect(() => { (async () => { try { setAllPackages(await fetchPackages()); } catch (_) { setAllPackages([]); } })(); }, []);

  const filtered = useMemo(() => {
    let list = (() => {
      if (!search.trim()) return contracts;
      const s = search.toLowerCase();
      return contracts.filter(c =>
        (c.clientName || '').toLowerCase().includes(s) ||
        (c.clientEmail || '').toLowerCase().includes(s) ||
        (c.eventType || '').toLowerCase().includes(s)
      );
    })();

    if (filter === 'completed') list = list.filter(c => !!c.eventCompleted);
    if (filter === 'pending') list = list.filter(c => !c.eventCompleted);

    const now = new Date().getTime();
    const mapped = list.map(c => {
      const ev = c.eventDate ? new Date(c.eventDate) : undefined;
      const t = ev && !isNaN(ev.getTime()) ? ev.getTime() : new Date(c.contractDate || c.createdAt || Date.now()).getTime();
      const diff = Math.abs(t - now);
      return { c, diff };
    });

    mapped.sort((a, b) => {
      const ap = a.c.eventCompleted ? 1 : 0;
      const bp = b.c.eventCompleted ? 1 : 0;
      if (ap !== bp) return ap - bp;
      return a.diff - b.diff;
    });

    return mapped.map(m => m.c);
  }, [contracts, search, filter]);

  const toggleFlag = async (id: string, field: keyof ContractItem) => {
    const current = contracts.find(c => c.id === id);
    if (!current) return;
    const next = !Boolean(current[field]);
    await updateDoc(doc(db, 'contracts', id), { [field]: next } as any);
    await fetchContracts();
  };

  const openEdit = (c: ContractItem) => {
    setEditing(c);
    setEditForm({
      clientName: c.clientName || '',
      clientEmail: c.clientEmail || '',
      eventDate: c.eventDate || '',
      eventTime: (c as any).eventTime || '',
      totalAmount: Number(c.totalAmount || 0),
      travelFee: Number(c.travelFee || 0),
      message: c.message || ''
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    const id = editing.id;
    const payload: Partial<ContractItem> = {
      clientName: String(editForm.clientName || ''),
      clientEmail: String(editForm.clientEmail || ''),
      eventDate: String(editForm.eventDate || ''),
      eventCompleted: editing.eventCompleted,
      totalAmount: Number(editForm.totalAmount || 0),
      travelFee: Number(editForm.travelFee || 0),
      message: String(editForm.message || ''),
    } as any;
    if (editForm.eventTime != null) (payload as any).eventTime = String(editForm.eventTime || '');
    await updateDoc(doc(db, 'contracts', id), payload as any);
    setEditing(null);
    await fetchContracts();
  };

  const remove = async (id: string) => {
    if (!confirm('¿Eliminar este contrato?')) return;
    await deleteDoc(doc(db, 'contracts', id));
    await fetchContracts();
  };

  const hasVideo = (c: ContractItem) => {
    const items = (c.services || []).map((s: any) => (String(s.name || s.id || '').toLowerCase()));
    return items.some(n => n.includes('video') || n.includes('vídeo') || n.includes('film'));
  };
  const hasPhoto = (c: ContractItem) => {
    const items = (c.services || []).map((s: any) => (String(s.name || s.id || '').toLowerCase()));
    return items.some(n => n.includes('foto') || n.includes('photo') || n.includes('ensaio')) || items.length > 0;
  };

  const relevantSteps = (c: ContractItem) => {
    const steps: (keyof PipelineStatus)[] = [];
    if (hasPhoto(c)) steps.push('backup', 'editingPhotos', 'photosDelivered');
    if (hasVideo(c)) steps.push('editingVideo', 'videoDelivered');
    return steps;
  };

  const progressFor = (c: ContractItem) => {
    const steps = relevantSteps(c);
    if (steps.length === 0) return 0;
    const p = c.pipeline || {};
    const done = steps.reduce((sum, k) => sum + (p[k] ? 1 : 0), 0);
    return Math.round((done / steps.length) * 100);
  };

  const togglePipelineStep = async (c: ContractItem, key: keyof PipelineStatus) => {
    const current = Boolean(c.pipeline?.[key]);
    const payload: any = { [`pipeline.${key}`]: !current };
    await updateDoc(doc(db, 'contracts', c.id), payload);
    await fetchContracts();
  };

  // ---- Import from Google Sheets (CSV) ----
  const parseGoogleSheetUrl = (url: string) => {
    try {
      const u = new URL(url);
      const idMatch = u.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
      const id = idMatch ? idMatch[1] : '';
      const gid = u.searchParams.get('gid') || '';
      if (!id) return null;
      const csv = `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ''}`;
      return { id, gid, csv };
    } catch (_) { return null; }
  };

  const csvToRows = (text: string) => {
    // Normalize newlines
    const str = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const firstLine = str.split('\n')[0] || '';
    // Detect delimiter: comma or semicolon
    const commaCount = (firstLine.match(/,/g) || []).length;
    const semiCount = (firstLine.match(/;/g) || []).length;
    const delim = semiCount > commaCount ? ';' : ',';

    const rows: string[][] = [];
    let i = 0, cur = '', row: string[] = [], inQuotes = false;
    while (i < str.length) {
      const ch = str[i];
      if (ch === '"') {
        if (inQuotes && str[i+1] === '"') { cur += '"'; i += 2; continue; }
        inQuotes = !inQuotes; i++; continue;
      }
      if (!inQuotes && (ch === delim || ch === '\n')) {
        row.push(cur); cur = '';
        if (ch === '\n') { rows.push(row); row = []; }
        i++; continue;
      }
      cur += ch; i++;
    }
    row.push(cur); rows.push(row);
    return rows.filter(r => r.length && r.some(c => c.trim().length));
  };

  const mapRowToContract = (headers: string[], cols: string[]): Partial<ContractItem> | null => {
    if (!cols) return null;
    const simplify = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const idx = (name: string) => {
      const n = simplify(name);
      return headers.findIndex(h => simplify(h).includes(n));
    };
    const get = (key: string) => { const i = idx(key); return i >= 0 ? cols[i] : ''; };

    const timestamp = get('marca temporal') || get('timestamp');
    const name = get('nome completo do signatário') || get('nome completo') || get('name') || get('cliente') || get('client');
    const email = get('dirección de correo') || get('email') || get('correio');
    const cpf = get('cpf');
    const rg = get('rg');
    const phone = get('número de telefone') || get('telefone') || get('phone');
    const start = get('data e hora de início') || get('data e hora') || get('inicio');
    const location = get('link da localização') || get('localização do evento') || get('google maps');
    const travel = get('valor do deslocamento');
    const evtType = get('tipo do evento') || get('tipo') || get('evento');
    const instagram = get('perfil do instagram');
    const payment = get('forma de pagamento');
    const address = get('endereço completo');
    const teaser = get('teaser') || get('incluir um teaser');

    // Multiple "Pacote contratado" columns and extras
    const services: any[] = [];
    headers.forEach((h, i) => {
      const hl = simplify(h);
      const val = (cols[i] || '').toString().trim();
      if (!val) return;
      if (hl.includes('pacote contratado') || hl.includes('servicos extras') || hl.includes('fotos impressas')) {
        let id = simplify(val);
        if (hl.includes('foto + video') || hl.includes('foto + video') || hl.includes('foto+video')) id = 'foto+video';
        if (hl.includes('video')) id = 'video';
        if (hl.includes('foto') && !hl.includes('video')) id = 'foto';
        services.push({ id, name: val || h, quantity: 1, price: 0 });
      }
    });

    const money = (v: string) => Number(String(v || '').replace(/[^0-9.,-]/g, '').replace(',', '.')) || 0;

    // Date/time split
    let eventDate = get('data') || get('fecha') || get('date');
    let eventTime = '';
    if (!eventDate && start) eventDate = start;
    if (eventDate && eventDate.includes(' ')) {
      const parts = eventDate.split(' ');
      eventDate = parts[0];
      eventTime = parts.slice(1).join(' ');
    }
    if (!eventTime) {
      const tCandidate = get('hora');
      if (tCandidate) eventTime = tCandidate;
    }

    const result: Partial<ContractItem> = {
      clientName: String(name || '').trim(),
      clientEmail: String(email || '').trim().toLowerCase(),
      eventDate: String(eventDate || '').trim(),
      eventType: String(evtType || '').trim(),
      totalAmount: money(get('total')),
      travelFee: money(travel),
      paymentMethod: String(payment || '').trim(),
      message: [instagram && `IG: ${instagram}`, location && `Maps: ${location}`].filter(Boolean).join(' \n '),
      createdAt: timestamp ? new Date(timestamp).toISOString() : new Date().toISOString(),
      eventCompleted: false,
      services,
      formSnapshot: {
        cpf, rg, phone, address, instagram, location, teaser,
        raw: Object.fromEntries(headers.map((h, i) => [h, cols[i]])),
        eventTime,
      },
    } as any;
    return result;
  };

  const importCsvText = async (text: string) => {
    const rows = csvToRows(text);
    if (rows.length < 2) { alert('Arquivo vazio'); return; }
    const headers = rows[0].map(h => h.trim());

    const batch = writeBatch(db);
    let imported = 0;
    for (let r = 1; r < rows.length; r++) {
      const cols = rows[r];
      const mapped = mapRowToContract(headers, cols);
      if (!mapped || !mapped.clientEmail) continue;
      const key = `${mapped.clientEmail}__${mapped.eventDate || ''}`.replace(/[^a-z0-9_@.-]/gi, '_');
      const ref = doc(collection(db, 'contracts'), key);
      batch.set(ref, { ...mapped }, { merge: true });
      imported++;
    }
    await batch.commit();
    alert(`Importados: ${imported}`);
    setImportOpen(false); setImportUrl(''); setImportFile(null);
    await fetchContracts();
  };

  const importFromSheet = async () => {
    if (!importUrl.trim()) return;
    const parsed = parseGoogleSheetUrl(importUrl.trim());
    const urlRaw = parsed?.csv || importUrl.trim();
    const proxyUrl = `/.netlify/functions/sheets-proxy?url=${encodeURIComponent(urlRaw)}`;
    setImporting(true);
    try {
      const res = await fetch(proxyUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Proxy error ${res.status}`);
      const text = await res.text();
      await importCsvText(text);
    } catch (e) {
      console.error('Falha ao importar', e);
      alert('Falha ao importar. Verifique o link CSV público da planilha.');
    } finally {
      setImporting(false);
    }
  };

  const importFromFile = async () => {
    if (!importFile) return;
    setImporting(true);
    try {
      const text = await importFile.text();
      await importCsvText(text);
    } catch (e) {
      console.error('Falha ao importar arquivo', e);
      alert('Falha ao importar arquivo CSV.');
    } finally {
      setImporting(false);
    }
  };

  const isPast = (c: ContractItem) => {
    if (!c.eventDate) return false;
    const d = new Date(c.eventDate);
    if (isNaN(d.getTime())) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    d.setHours(0, 0, 0, 0);
    return d.getTime() < today.getTime();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="section-title">Gestión de Contratos</h2>
        <div className="flex items-center gap-2">
          <select value={filter} onChange={e => setFilter(e.target.value as any)} className="px-3 py-2 border rounded-none text-sm">
            <option value="all">Todos</option>
            <option value="pending">Pendientes</option>
            <option value="completed">Completados</option>
          </select>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar por cliente/email" className="px-3 py-2 border rounded-none" />
          <button onClick={() => setImportOpen(true)} className="border-2 border-black text-black px-3 py-2 rounded-none hover:bg-black hover:text-white">Importar CSV</button>
        </div>
      </div>

      {importOpen && (
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <div className="text-sm mb-2">Sube un archivo CSV exportado de Google Sheets.</div>
          <input type="file" accept=".csv,text/csv" onChange={e => setImportFile(e.target.files && e.target.files[0] ? e.target.files[0] : null)} className="w-full" />
          <div className="mt-3 flex gap-2">
            <button disabled={importing || !importFile} onClick={importFromFile} className="border-2 border-black bg-black text-white px-3 py-2 rounded-none hover:opacity-90 disabled:opacity-50">{importing ? 'Importando…' : 'Importar CSV'}</button>
            <button disabled={importing} onClick={() => { setImportOpen(false); setImportUrl(''); setImportFile(null); }} className="border-2 border-black text-black px-3 py-2 rounded-none hover:bg-black hover:text-white">Cancelar</button>
          </div>
          <div className="text-xs text-gray-600 mt-2">En Google Sheets: Archivo → Descargar → Valores separados por comas (.csv).</div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="grid grid-cols-12 p-3 text-xs font-medium border-b">
          <div className="col-span-1" />
          <div className="col-span-3"><User size={14} title="Nombre" /></div>
          <div className="col-span-3"><Calendar size={14} title="Fecha de evento" /></div>
          <div className="col-span-1"><Clock size={14} title="Hora" /></div>
          <div className="col-span-2"><DollarSign size={14} title="Valor total" /></div>
          <div className="col-span-1"><DollarSign size={14} title="A pagar" /></div>
          <div className="col-span-1 text-right"><Settings size={14} title="Acciones" /></div>
        </div>
        {loading && <div className="p-4 text-sm text-gray-500">Cargando...</div>}
        {!loading && filtered.length === 0 && <div className="p-4 text-sm text-gray-500">Sin resultados</div>}
        <div className="divide-y">
          {filtered.map(c => (
            <div key={c.id} className={`grid grid-cols-12 p-3 items-center ${c.eventCompleted ? 'bg-green-50 text-green-800' : ''} ${(!c.eventCompleted && isPast(c)) ? 'text-red-600' : ''}`}>
              <div className="col-span-1">
                <button onClick={() => setExpanded(e => ({ ...e, [c.id]: !e[c.id] }))} className="border-2 border-black text-black px-2 py-1 rounded-none hover:bg-black hover:text-white inline-flex items-center">
                  {expanded[c.id] ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}
                </button>
              </div>
              <div className="col-span-3 lowercase first-letter:uppercase">{c.clientName || 'cliente'}</div>
              <div className="col-span-3 text-sm">{c.eventDate || '-'}</div>
              <div className="col-span-1 text-sm">{(c as any).eventTime || '-'}</div>
              <div className="col-span-2 font-semibold">R$ {Number(c.totalAmount || 0).toFixed(2)}</div>
              <div className="col-span-1 font-semibold">R$ {(() => {
                const form = (c as any).formSnapshot || {};
                const servicesEffective = Array.isArray(c.services)
                  ? c.services.reduce((sum, it: any, idx: number) => {
                      const price = Number(String(it.price || '').replace(/[^0-9]/g, ''));
                      const qty = Number(it.quantity || 1);
                      const coupon = form[`discountCoupon_${idx}`];
                      const isFree = coupon === 'FREE' && it.id && String(it.id).includes('prewedding') && !String(it.id).includes('teaser');
                      if (isFree) return sum;
                      return sum + price * qty;
                    }, 0) + Number(c.travelFee || 0)
                  : Number(c.travelFee || 0);
                const storeItemsTotal = Array.isArray(c.storeItems)
                  ? c.storeItems.reduce((sum, it: any) => sum + (Number(it.price || 0) * Number(it.quantity || 1)), 0)
                  : 0;
                const total = Number(c.totalAmount || 0);
                const hasServices = Array.isArray(c.services) && c.services.length > 0;
                const deposit = hasServices
                  ? Math.ceil(servicesEffective * 0.2 + storeItemsTotal * 0.5)
                  : Math.ceil(total * 0.5);
                return Math.max(0, total - deposit).toFixed(2);
              })()}</div>
              <div className="col-span-1 text-right">
                <div className="inline-flex items-center gap-2">
                  {c.pdfUrl && (
                    <a href={c.pdfUrl} target="_blank" rel="noopener noreferrer" title="Ver PDF" className="border-2 border-black text-black px-2 py-1 rounded-none hover:bg-black hover:text-white inline-flex items-center">
                      <LinkIcon size={14} />
                    </a>
                  )}
                  <div className="w-24 h-2 bg-gray-200 rounded overflow-hidden" title={`Progreso: ${progressFor(c)}%`}>
                    <div className="h-full bg-secondary" style={{ width: `${progressFor(c)}%` }} />
                  </div>
                  <div className="relative inline-block text-left">
                    <button onClick={() => setPipelineOpen(p => ({ ...p, [c.id]: !p[c.id] }))} className="px-2 py-1 text-xs border-2 border-black hover:bg-black hover:text-white">Etapas</button>
                    {pipelineOpen[c.id] && (
                      <div className="absolute right-0 mt-2 w-56 bg-white border border-gray-200 shadow-lg z-40 p-2 text-left">
                        {(() => {
                          const steps = relevantSteps(c);
                          const entries: { key: any; label: string }[] = [
                            { key: 'backup', label: 'Backup' },
                            { key: 'editingPhotos', label: 'Editando fotos' },
                            { key: 'photosDelivered', label: 'Fotos entregadas' },
                            { key: 'editingVideo', label: 'Editando video' },
                            { key: 'videoDelivered', label: 'Video entregado' },
                          ];
                          return entries.filter(e => steps.includes(e.key)).map(e => (
                            <label key={e.key} className="flex items-center gap-2 py-1 text-sm">
                              <input type="checkbox" checked={Boolean((c as any).pipeline?.[e.key])} onChange={() => togglePipelineStep(c as any, e.key)} />
                              <span>{e.label}</span>
                            </label>
                          ));
                        })()}
                      </div>
                    )}
                  </div>
                  <button onClick={() => toggleFlag(c.id, 'eventCompleted')} className={`px-2 py-1 text-xs border-2 rounded-none ${c.eventCompleted ? 'bg-green-600 text-white border-green-600 hover:bg-green-700' : 'border-black text-black hover:bg-black hover:text-white'}`}>Completado</button>
                  <button onClick={() => remove(c.id)} title="Eliminar" className="border-2 border-black text-black px-2 py-1 rounded-none hover:bg-black hover:text-white inline-flex items-center"><Trash2 size={14}/></button>
                </div>
              </div>
              {expanded[c.id] && (
                <div className="col-span-12 mt-3">
                  <div className="border rounded-lg p-3 bg-gray-50">
                    <div className="flex items-center justify-end gap-2 mb-3">
                      <button onClick={() => openEdit(c)} title="Modificar" className="border-2 border-black text-black px-2 py-1 rounded-none hover:bg-black hover:text-white inline-flex items-center">
                        <Pencil size={14} />
                      </button>
                      <button onClick={() => remove(c.id)} title="Eliminar" className="border-2 border-black text-black px-2 py-1 rounded-none hover:bg-black hover:text-white inline-flex items-center">
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                      <div className="flex items-center gap-2"><Phone size={14} className="text-gray-600"/><span>{c.formSnapshot?.phone || '-'}</span></div>
                      <div className="flex items-center gap-2"><MapPin size={14} className="text-gray-600"/><span>{c.formSnapshot?.address || '-'}</span></div>
                      <div className="flex items-center gap-2"><FileText size={14} className="text-gray-600"/><span>{c.eventType || '-'}</span></div>
                    </div>

                    <div className="mt-3">
                      <div className="text-xs font-medium mb-2 flex items-center gap-2"><FileText size={14}/> Serviços</div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="text-left text-gray-600">
                              <th className="py-1">Item</th>
                              <th className="py-1">Cant.</th>
                              <th className="py-1">Precio</th>
                              <th className="py-1">Total</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(c.services || []).map((it: any, idx: number) => {
                              const qty = Number(it.quantity ?? 1);
                              const price = Number(String(it.price || '').replace(/[^0-9]/g, ''));
                              const total = price * qty;
                              return (
                                <tr key={idx} className="border-t">
                                  <td className="py-1">{it.name || it.id || '—'}</td>
                                  <td className="py-1">{qty}</td>
                                  <td className="py-1">R$ {price.toFixed(2)}</td>
                                  <td className="py-1">R$ {total.toFixed(2)}</td>
                                </tr>
                              );
                            })}
                            {Array.isArray(c.storeItems) && c.storeItems.map((it: any, idx: number) => (
                              <tr key={`store-${idx}`} className="border-t">
                                <td className="py-1">{it.name}</td>
                                <td className="py-1">{Number(it.quantity)}</td>
                                <td className="py-1">R$ {Number(it.price).toFixed(2)}</td>
                                <td className="py-1">R$ {(Number(it.price) * Number(it.quantity)).toFixed(2)}</td>
                              </tr>
                            ))}
                            {Number(c.travelFee || 0) > 0 && (
                              <tr className="border-t">
                                <td className="py-1">Deslocamento</td>
                                <td className="py-1">1</td>
                                <td className="py-1">R$ {Number(c.travelFee).toFixed(2)}</td>
                                <td className="py-1">R$ {Number(c.travelFee).toFixed(2)}</td>
                              </tr>
                            )}
                            {!((c.services && c.services.length) || (c.storeItems && c.storeItems.length) || Number(c.travelFee || 0) > 0) && (
                              <tr className="border-t"><td className="py-2 text-gray-500" colSpan={4}>Sin items</td></tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                      <div className="mt-2 flex justify-end">
                        <div className="text-sm font-semibold text-green-700">
                          Total: R$ {(() => {
                            const servicesTotal = (c.services || []).reduce((sum: number, it: any) => {
                              const qty = Number(it.quantity ?? 1);
                              const price = Number(String(it.price || '').replace(/[^0-9]/g, ''));
                              return sum + price * qty;
                            }, 0);
                            const storeTotal = Array.isArray(c.storeItems)
                              ? c.storeItems.reduce((sum: number, it: any) => sum + (Number(it.price || 0) * Number(it.quantity || 1)), 0)
                              : 0;
                            const travel = Number(c.travelFee || 0);
                            return (servicesTotal + storeTotal + travel).toFixed(2);
                          })()}
                        </div>
                      </div>
                    </div>

                    {(() => {
                      const simplify = (s: string) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                      const names = (c.services || []).map((s: any) => simplify(s.name || s.id));
                      const matched = allPackages.filter(p => names.some(n => n && (simplify(p.title).includes(n) || n.includes(simplify(p.title)))));
                      if (!matched.length) return null;
                      return (
                        <div className="mt-4">
                          <div className="text-xs font-medium mb-2">Paquetes contratados</div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {matched.map(p => (
                              <div key={p.id} className="border rounded p-3 bg-white">
                                <div className="font-medium">{p.title}</div>
                                <div className="text-xs text-gray-600">Tipo: {p.type} • Duración: {p.duration} • Precio: R$ {Number(p.price).toFixed(2)}</div>
                                {Array.isArray(p.features) && p.features.length > 0 && (
                                  <ul className="list-disc list-inside text-sm mt-2 text-gray-700">
                                    {p.features.map((f, i) => (<li key={i}>{f}</li>))}
                                  </ul>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {c.message && (
                      <div className="mt-3 text-sm text-gray-700">
                        <div className="text-xs font-medium mb-1">Notas</div>
                        <div className="whitespace-pre-line">{c.message}</div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    {editing && (
      <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl border border-gray-200 w-full max-w-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-medium">Editar Contrato</h3>
            <button onClick={() => setEditing(null)} className="text-gray-500 hover:text-gray-900">✕</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-600">Nombre</label>
              <input value={editForm.clientName || ''} onChange={e => setEditForm((f: any) => ({ ...f, clientName: e.target.value }))} className="w-full px-3 py-2 border rounded-none" />
            </div>
            <div>
              <label className="text-xs text-gray-600">Email</label>
              <input value={editForm.clientEmail || ''} onChange={e => setEditForm((f: any) => ({ ...f, clientEmail: e.target.value }))} className="w-full px-3 py-2 border rounded-none" />
            </div>
            <div>
              <label className="text-xs text-gray-600">Fecha evento</label>
              <input type="date" value={editForm.eventDate || ''} onChange={e => setEditForm((f: any) => ({ ...f, eventDate: e.target.value }))} className="w-full px-3 py-2 border rounded-none" />
            </div>
            <div>
              <label className="text-xs text-gray-600">Hora</label>
              <input type="time" value={editForm.eventTime || ''} onChange={e => setEditForm((f: any) => ({ ...f, eventTime: e.target.value }))} className="w-full px-3 py-2 border rounded-none" />
            </div>
            <div>
              <label className="text-xs text-gray-600">Total</label>
              <input type="number" step="0.01" value={editForm.totalAmount ?? 0} onChange={e => setEditForm((f: any) => ({ ...f, totalAmount: e.target.value }))} className="w-full px-3 py-2 border rounded-none" />
            </div>
            <div>
              <label className="text-xs text-gray-600">Deslocamento</label>
              <input type="number" step="0.01" value={editForm.travelFee ?? 0} onChange={e => setEditForm((f: any) => ({ ...f, travelFee: e.target.value }))} className="w-full px-3 py-2 border rounded-none" />
            </div>
            <div className="md:col-span-2">
              <label className="text-xs text-gray-600">Notas</label>
              <textarea value={editForm.message || ''} onChange={e => setEditForm((f: any) => ({ ...f, message: e.target.value }))} className="w-full px-3 py-2 border rounded-none" rows={3} />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button onClick={() => setEditing(null)} className="border-2 border-black text-black px-3 py-2 rounded-none hover:bg-black hover:text-white">Cancelar</button>
            <button onClick={saveEdit} className="border-2 border-black bg-black text-white px-3 py-2 rounded-none hover:opacity-90">Guardar</button>
          </div>
        </div>
      </div>
    )}
  </div>
  );
};

export default ContractsManagement;
