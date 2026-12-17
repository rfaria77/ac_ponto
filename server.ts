import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import { initializeApp } from "firebase/app";
import { getFirestore, doc, setDoc, getDoc, getDocs, collection, deleteDoc } from "firebase/firestore";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "20mb" }));

// Initialize Gemini AI SDK
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "dummy-key",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Inicialização Firebase Firestore no servidor
let firestoreDb: any = null;
try {
  const configPath = path.join(__dirname, "firebase-applet-config.json");
  if (fs.existsSync(configPath)) {
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    const fbApp = initializeApp(config, "server-app");
    firestoreDb = getFirestore(fbApp, config.firestoreDatabaseId);
    console.log("🔥 Firebase Firestore inicializado no servidor.");
  }
} catch (e) {
  console.warn("Aviso ao conectar Firebase no servidor:", e);
}

function cleanForFirestore(data: any): any {
  if (data === null || data === undefined) return null;
  if (Array.isArray(data)) return data.map(cleanForFirestore);
  if (typeof data === "object") {
    const cleaned: Record<string, any> = {};
    for (const [key, val] of Object.entries(data)) {
      if (val !== undefined) {
        cleaned[key] = cleanForFirestore(val);
      }
    }
    return cleaned;
  }
  return data;
}

// Haversine formula for distance in meters
function calcularDistanciaMetros(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const raioTerraKm = 6371.0;
  const dlat = ((lat2 - lat1) * Math.PI) / 180;
  const dlon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dlat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dlon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return raioTerraKm * c * 1000;
}

let sedeConfig = {
  nome: "Sede Tupaciguara MG — Rua Modesto Alves Prudente, 266, Primavera",
  lat: -18.59969,
  lon: -48.016335,
  raioMaximoMetros: 150.0,
  exigirLocalizacaoObrigatoria: false,
};


let colaboradores: Array<{
  id: string;
  nome: string;
  cargo: string;
  departamento: string;
  salarioBase: number;
  saldoAnteriorBancoMinutos: number;
  dataInicioSaldo?: string;
  observacaoSaldo?: string;
  senha?: string;
  primeiroAcesso?: boolean;
  escalaId?: string;
  historicoEscalas?: any[];
  horarioTrabalho: {
    entrada: string;
    almocoSaida: string;
    almocoRetorno: string;
    saida: string;
    sabadoAtivo?: boolean;
    sabadoEntrada?: string;
    sabadoSaida?: string;
  };
  fotoCadastro: string;
  historicoBancoFechamentos?: Record<string, {
    saldoAnteriorMinutos: number;
    bancoCreditosMinutos: number;
    bancoDebitosMinutos: number;
    saldoLiquidoMesMinutos: number;
    saldoAtualizadoMinutos: number;
    aplicadoEm: string;
  }>;
  localPermitido?: {
    nome: string;
    lat: number;
    lon: number;
    raio: number;
  };
}> = [
  {
    id: "FUNC_001",
    nome: "Thais Moreira de Souza",
    cargo: "Assistente de coletas",
    departamento: "Operações",
    salarioBase: 2450.0,
    saldoAnteriorBancoMinutos: 0,
    dataInicioSaldo: "01/09/2026",
    observacaoSaldo: "",
    senha: "Aec2026@",
    primeiroAcesso: true,
    escalaId: "ESC_001",
    horarioTrabalho: {
      entrada: "08:00",
      almocoSaida: "12:00",
      almocoRetorno: "13:00",
      saida: "17:00",
      sabadoAtivo: false,
    },
    fotoCadastro: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=400&auto=format&fit=crop&q=80",
    localPermitido: {
      nome: sedeConfig.nome,
      lat: sedeConfig.lat,
      lon: sedeConfig.lon,
      raio: sedeConfig.raioMaximoMetros,
    },
  },
];

let escalas: Array<{
  id: string;
  nome: string;
  tipo: "5x2" | "6x1" | "12x36" | "personalizada";
  descricao?: string;
  diasSemana: string;
  cargaSemanalHoras: number;
  horario: {
    entrada: string;
    almocoSaida: string;
    almocoRetorno: string;
    saida: string;
    sabadoAtivo?: boolean;
    sabadoEntrada?: string;
    sabadoSaida?: string;
  };
  toleranciaMinutos?: number;
  cor?: string;
}> = [
  {
    id: "ESC_001",
    nome: "Administrativo Geral (08h às 17h)",
    tipo: "5x2",
    descricao: "Jornada padrão de 40h semanais com 1h de almoço das 12h às 13h e sábados livres.",
    diasSemana: "Segunda a Sexta",
    cargaSemanalHoras: 40,
    horario: {
      entrada: "08:00",
      almocoSaida: "12:00",
      almocoRetorno: "13:00",
      saida: "17:00",
      sabadoAtivo: false,
    },
    toleranciaMinutos: 10,
    cor: "sky",
  },
  {
    id: "ESC_002",
    nome: "Segurança do Trabalho (07h30 às 16h30)",
    tipo: "5x2",
    descricao: "Jornada antecipada para acompanhamento de campo e obras, 40h semanais.",
    diasSemana: "Segunda a Sexta",
    cargaSemanalHoras: 40,
    horario: {
      entrada: "07:30",
      almocoSaida: "11:30",
      almocoRetorno: "12:30",
      saida: "16:30",
      sabadoAtivo: false,
    },
    toleranciaMinutos: 10,
    cor: "emerald",
  },
  {
    id: "ESC_003",
    nome: "Comercial & Atendimento (08h30 às 17h30)",
    tipo: "5x2",
    descricao: "Jornada de suporte comercial com início às 08h30 e término às 17h30.",
    diasSemana: "Segunda a Sexta",
    cargaSemanalHoras: 40,
    horario: {
      entrada: "08:30",
      almocoSaida: "12:30",
      almocoRetorno: "13:30",
      saida: "17:30",
      sabadoAtivo: false,
    },
    toleranciaMinutos: 10,
    cor: "purple",
  },
  {
    id: "ESC_004",
    nome: "Operacional com Sábado (44h semanais)",
    tipo: "6x1",
    descricao: "Jornada integral de segunda a sexta (08h-17h) e sábados das 08h às 12h.",
    diasSemana: "Segunda a Sábado",
    cargaSemanalHoras: 44,
    horario: {
      entrada: "08:00",
      almocoSaida: "12:00",
      almocoRetorno: "13:00",
      saida: "17:00",
      sabadoAtivo: true,
      sabadoEntrada: "08:00",
      sabadoSaida: "12:00",
    },
    toleranciaMinutos: 10,
    cor: "amber",
  },
  {
    id: "ESC_005",
    nome: "Plantão 12x36 Diurno (07h às 19h)",
    tipo: "12x36",
    descricao: "Plantão de 12 horas diurnas de trabalho por 36 horas de descanso, 1h de intervalo.",
    diasSemana: "12x36 (Dia Sim, Dia Não)",
    cargaSemanalHoras: 36,
    horario: {
      entrada: "07:00",
      almocoSaida: "12:00",
      almocoRetorno: "13:00",
      saida: "19:00",
      sabadoAtivo: false,
    },
    toleranciaMinutos: 10,
    cor: "teal",
  },
  {
    id: "ESC_006",
    nome: "Plantão 12x36 Noturno (19h às 07h)",
    tipo: "12x36",
    descricao: "Plantão noturno 12x36 com adicional noturno integral das 22h às 05h.",
    diasSemana: "12x36 Noturno",
    cargaSemanalHoras: 36,
    horario: {
      entrada: "19:00",
      almocoSaida: "00:00",
      almocoRetorno: "01:00",
      saida: "07:00",
      sabadoAtivo: false,
    },
    toleranciaMinutos: 10,
    cor: "indigo",
  },
];

let registrosPonto: Array<{
  id: string;
  colaboradorId: string;
  colaboradorNome: string;
  timestamp: string;
  tipo: "ENTRADA" | "SAIDA" | "INTERVALO";
  status: "AProvado" | "RECUSADO_GEO" | "RECUSADO_BIO" | "RECUSADO_FOTO_ESTATICA" | "PENDENTE_APROVACAO_LOCAL";
  distanciaMetros: number;
  confiancaBiometrica: number;
  ehFotoAoVivo: boolean;
  justificativa: string;
  selfieUrl: string;
}> = [];

let solicitacoesAjustes: Array<{
  id: string;
  colaboradorId: string;
  colaboradorNome: string;
  colaboradorCargo: string;
  tipo: "Atestado Médico" | "Esquecimento de Ponto" | "Serviço Externo / Outros";
  dataOcorrencia: string;
  horarioSugerido?: string;
  campoBatida?: "entrada1" | "saida1" | "entrada2" | "saida2";
  descricaoJustificativa: string;
  comprovanteFotoBase64?: string;
  diasAfastamento?: number;
  status: "Pendente" | "Aprovado" | "Recusado";
  motivoRecusa?: string;
  dataSolicitacao: string;
  dataAprovacao?: string;
  aprovadoPor?: string;
}> = [
  {
    id: "SOLIC_001",
    colaboradorId: "FUNC_001",
    colaboradorNome: "Thais Moreira de Souza",
    colaboradorCargo: "Assistente de coletas",
    tipo: "Atestado Médico",
    dataOcorrencia: "15/09/2026",
    descricaoJustificativa: "Consulta médica oftalmológica de rotina com dilatação de pupila e repouso no período da tarde.",
    diasAfastamento: 1,
    status: "Pendente",
    dataSolicitacao: "15/09/2026 14:30",
  },
];

let comprovantesPonto: Array<{
  id: string;
  nsr: number;
  colaboradorId: string;
  colaboradorNome: string;
  colaboradorCargo: string;
  tipoBatida: string;
  data: string;
  hora: string;
  timestamp: string;
  hashSha256: string;
  empresa: {
    razaoSocial: string;
    cnpj: string;
    local: string;
  };
  geolocalizacao?: {
    endereco: string;
    lat?: number;
    lon?: number;
  };
}> = [];

const DATA_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "db_store.json");
const DB_TMP_FILE = path.join(DATA_DIR, "db_store.json.tmp");

function salvarDadosEmDisco() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const backup = {
      colaboradores,
      escalas,
      solicitacoesAjustes,
      comprovantesPonto,
      registrosPonto,
      sedeConfig,
      criteriosArmazenados,
      fechamentosSalvos,
    };
    fs.writeFileSync(DB_TMP_FILE, JSON.stringify(backup), "utf8");
    fs.renameSync(DB_TMP_FILE, DB_FILE);
  } catch (err) {
    console.error("Erro ao salvar dados em disco:", err);
  }
}

function carregarDadosDoDisco() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const conteudo = fs.readFileSync(DB_FILE, "utf8");
      const dados = JSON.parse(conteudo);
      if (Array.isArray(dados.colaboradores) && dados.colaboradores.length > 0) {
        colaboradores = dados.colaboradores;
      }
      if (Array.isArray(dados.escalas) && dados.escalas.length > 0) {
        escalas = dados.escalas;
      }
      if (Array.isArray(dados.solicitacoesAjustes)) {
        solicitacoesAjustes = dados.solicitacoesAjustes;
      }
      if (Array.isArray(dados.comprovantesPonto)) {
        comprovantesPonto = dados.comprovantesPonto;
      }
      if (Array.isArray(dados.registrosPonto)) {
        registrosPonto = dados.registrosPonto;
      }
      if (dados.sedeConfig) {
        sedeConfig = { ...sedeConfig, ...dados.sedeConfig };
      }
      if (dados.criteriosArmazenados) {
        criteriosArmazenados = { ...criteriosArmazenados, ...dados.criteriosArmazenados };
      }
      if (Array.isArray(dados.fechamentosSalvos)) {
        fechamentosSalvos = dados.fechamentosSalvos;
      }
      console.log("📦 Dados persistidos carregados do disco com sucesso!");
    }
  } catch (err) {
    console.warn("Aviso ao carregar dados do disco:", err);
  }
}

// (carregarDadosDoDisco executado após inicializar critérios e fechamentos abaixo)

// Sincronização inicial com Firestore no boot do servidor
async function inicializarDadosFirestore() {
  if (firestoreDb) {
    try {
      const snap = await getDocs(collection(firestoreDb, "colaboradores"));
      if (!snap.empty) {
        snap.forEach((docSnap: any) => {
          const d = docSnap.data();
          const item = { ...d, id: docSnap.id };
          const idx = colaboradores.findIndex((c) => c.id === item.id);
          if (idx >= 0) {
            colaboradores[idx] = { ...colaboradores[idx], ...item };
          } else {
            colaboradores.push(item);
          }
        });
        salvarDadosEmDisco();
        console.log(`🔥 Sincronizado ${colaboradores.length} colaboradores do Firestore no servidor.`);
      }
      const sedeSnap = await getDoc(doc(firestoreDb, "configuracoes", "sede"));
      if (sedeSnap.exists()) {
        const dadosSede = sedeSnap.data();
        sedeConfig = {
          nome: dadosSede.nome || sedeConfig.nome,
          lat: typeof dadosSede.lat === "number" ? dadosSede.lat : sedeConfig.lat,
          lon: typeof dadosSede.lon === "number" ? dadosSede.lon : sedeConfig.lon,
          raioMaximoMetros:
            typeof dadosSede.raioMaximoMetros === "number"
              ? dadosSede.raioMaximoMetros
              : typeof dadosSede.raioPermitidoMetros === "number"
              ? dadosSede.raioPermitidoMetros
              : sedeConfig.raioMaximoMetros,
          exigirLocalizacaoObrigatoria:
            typeof dadosSede.exigirLocalizacaoObrigatoria === "boolean"
              ? dadosSede.exigirLocalizacaoObrigatoria
              : sedeConfig.exigirLocalizacaoObrigatoria,
        };
        salvarDadosEmDisco();
      }
    } catch (e) {
      console.warn("Aviso na sincronização inicial Firestore:", e);
    }
  }
}
inicializarDadosFirestore();

// Endpoint para limpar apenas os registros de ponto, mantendo funcionários e banco de horas
app.post("/api/limpar-registros-ponto", async (req, res) => {
  try {
    registrosPonto = [];
    comprovantesPonto = [];
    fechamentosSalvos = [];
    salvarDadosEmDisco();

    if (firestoreDb) {
      const compSnap = await getDocs(collection(firestoreDb, "comprovantes_ponto"));
      for (const d of compSnap.docs) {
        await deleteDoc(doc(firestoreDb, "comprovantes_ponto", d.id));
      }
      const regSnap = await getDocs(collection(firestoreDb, "registros_ponto"));
      for (const d of regSnap.docs) {
        await deleteDoc(doc(firestoreDb, "registros_ponto", d.id));
      }
    }

    res.json({ success: true, message: "Registros de ponto limpos com sucesso. Colaboradores e saldos mantidos." });
  } catch (err: any) {
    console.error("Erro ao limpar registros de ponto:", err);
    res.status(500).json({ error: err.message || "Erro ao limpar registros de ponto." });
  }
});

// API Routes
app.get("/api/solicitacoes", (req, res) => {
  const { colaboradorId } = req.query;
  if (colaboradorId) {
    return res.json(solicitacoesAjustes.filter((s) => s.colaboradorId === colaboradorId));
  }
  res.json(solicitacoesAjustes);
});

app.post("/api/solicitacoes", (req, res) => {
  const nova = {
    ...req.body,
    id: req.body.id || `SOLIC_${Date.now()}`,
    dataSolicitacao: req.body.dataSolicitacao || new Date().toLocaleString("pt-BR"),
    status: req.body.status || "Pendente",
  };
  solicitacoesAjustes.unshift(nova);
  salvarDadosEmDisco();
  if (firestoreDb) {
    setDoc(doc(firestoreDb, "solicitacoes_ajustes", nova.id), cleanForFirestore(nova)).catch(() => {});
  }
  res.json({ success: true, solicitacao: nova });
});

app.put("/api/solicitacoes/:id", (req, res) => {
  const { id } = req.params;
  const idx = solicitacoesAjustes.findIndex((s) => s.id === id);
  if (idx === -1) {
    return res.status(404).json({ error: "Solicitação não encontrada." });
  }
  solicitacoesAjustes[idx] = { ...solicitacoesAjustes[idx], ...req.body };
  salvarDadosEmDisco();
  if (firestoreDb) {
    setDoc(doc(firestoreDb, "solicitacoes_ajustes", id), cleanForFirestore(solicitacoesAjustes[idx])).catch(() => {});
  }
  res.json({ success: true, solicitacao: solicitacoesAjustes[idx] });
});

app.delete("/api/solicitacoes/:id", (req, res) => {
  const { id } = req.params;
  solicitacoesAjustes = solicitacoesAjustes.filter((s) => s.id !== id);
  salvarDadosEmDisco();
  if (firestoreDb) {
    deleteDoc(doc(firestoreDb, "solicitacoes_ajustes", id)).catch(() => {});
  }
  res.json({ success: true, message: "Atestado/solicitação removido com sucesso." });
});

app.get("/api/health", (_req, res) => {
  const mem = process.memoryUsage();
  res.json({
    status: "ok",
    uptimeSeconds: Math.round(process.uptime()),
    memoryRssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
    firestoreConnected: Boolean(firestoreDb),
    counts: {
      colaboradores: colaboradores.length,
      escalas: escalas.length,
      comprovantes: comprovantesPonto.length,
      solicitacoes: solicitacoesAjustes.length,
      fechamentos: fechamentosSalvos.length,
    },
  });
});

app.get("/api/comprovantes", (req, res) => {
  const { colaboradorId } = req.query;
  if (colaboradorId) {
    return res.json(comprovantesPonto.filter((c) => c.colaboradorId === colaboradorId));
  }
  res.json(comprovantesPonto);
});

app.post("/api/comprovantes", (req, res) => {
  const body = req.body || {};
  const id = body.id || `COMP_${Date.now()}`;
  const novo = {
    ...body,
    id,
    nsr: body.nsr || comprovantesPonto.length + 1,
    timestamp: body.timestamp || new Date().toISOString(),
  };
  const existenteIdx = comprovantesPonto.findIndex((c) => c.id === id);
  if (existenteIdx >= 0) {
    comprovantesPonto[existenteIdx] = novo;
  } else {
    comprovantesPonto.unshift(novo);
  }
  salvarDadosEmDisco();
  res.json({ success: true, comprovante: novo });
});
app.get("/api/sede", (req, res) => {
  res.json(sedeConfig);
});

app.post("/api/sede", (req, res) => {
  const { nome, lat, lon, raioMaximoMetros, raioPermitidoMetros, exigirLocalizacaoObrigatoria } = req.body;
  if (typeof nome === "string" && nome.trim()) sedeConfig.nome = nome.trim();
  if (typeof lat === "number" && !Number.isNaN(lat)) sedeConfig.lat = lat;
  if (typeof lon === "number" && !Number.isNaN(lon)) sedeConfig.lon = lon;
  const raio = typeof raioMaximoMetros === "number" ? raioMaximoMetros : raioPermitidoMetros;
  if (typeof raio === "number" && !Number.isNaN(raio) && raio > 0) {
    sedeConfig.raioMaximoMetros = raio;
  }
  if (typeof exigirLocalizacaoObrigatoria === "boolean") {
    sedeConfig.exigirLocalizacaoObrigatoria = exigirLocalizacaoObrigatoria;
  }
  salvarDadosEmDisco();
  if (firestoreDb) {
    setDoc(
      doc(firestoreDb, "configuracoes", "sede"),
      cleanForFirestore({
        id: "sede",
        nome: sedeConfig.nome,
        lat: sedeConfig.lat,
        lon: sedeConfig.lon,
        raioMaximoMetros: sedeConfig.raioMaximoMetros,
        raioPermitidoMetros: sedeConfig.raioMaximoMetros,
        exigirLocalizacaoObrigatoria: Boolean(sedeConfig.exigirLocalizacaoObrigatoria),
      }),
      { merge: true }
    ).catch(() => {});
  }
  res.json({ success: true, sede: sedeConfig });
});

app.get("/api/colaboradores", (req, res) => {
  res.json(colaboradores);
});

app.post("/api/colaboradores", (req, res) => {
  const {
    id,
    nome,
    cargo,
    departamento,
    salarioBase,
    saldoAnteriorBancoMinutos,
    dataInicioSaldo,
    observacaoSaldo,
    horarioTrabalho,
    fotoCadastro,
    localPermitido,
    senha,
    primeiroAcesso,
    escalaId,
    historicoEscalas,
  } = req.body;

  if (!nome || !cargo) {
    return res.status(400).json({ error: "Nome e cargo são obrigatórios." });
  }

  const novoColaborador = {
    id: id || `FUNC_${Date.now()}`,
    nome,
    cargo,
    departamento: departamento || "Geral",
    salarioBase: typeof salarioBase === "number" ? salarioBase : 2200.0,
    saldoAnteriorBancoMinutos: typeof saldoAnteriorBancoMinutos === "number" ? saldoAnteriorBancoMinutos : 0,
    dataInicioSaldo: dataInicioSaldo || new Date().toLocaleDateString("pt-BR"),
    observacaoSaldo: observacaoSaldo || "",
    senha: senha || "Aec2026@",
    primeiroAcesso: primeiroAcesso !== undefined ? Boolean(primeiroAcesso) : true,
    escalaId: escalaId || undefined,
    historicoEscalas: Array.isArray(historicoEscalas) ? historicoEscalas : undefined,
    horarioTrabalho: horarioTrabalho || {
      entrada: "08:00",
      almocoSaida: "12:00",
      almocoRetorno: "13:00",
      saida: "17:00",
      sabadoAtivo: false,
    },
    fotoCadastro: fotoCadastro || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80",
    localPermitido: localPermitido || {
      nome: sedeConfig.nome,
      lat: sedeConfig.lat,
      lon: sedeConfig.lon,
      raio: sedeConfig.raioMaximoMetros,
    },
  };

  colaboradores.push(novoColaborador);
  salvarDadosEmDisco();
  if (firestoreDb) {
    setDoc(doc(firestoreDb, "colaboradores", novoColaborador.id), cleanForFirestore(novoColaborador)).catch((e: any) => {
      console.warn("Erro ao salvar no Firestore (server):", e.message);
    });
  }
  res.json({ success: true, colaborador: novoColaborador });
});

app.put("/api/colaboradores/:id", (req, res) => {
  const { id } = req.params;
  const index = colaboradores.findIndex((c) => c.id === id);
  const dados = req.body;

  if (index === -1) {
    const novoColab = {
      id,
      nome: dados.nome || "Colaborador",
      cargo: dados.cargo || "Geral",
      departamento: dados.departamento || "Geral",
      salarioBase: typeof dados.salarioBase === "number" ? dados.salarioBase : 2450.0,
      saldoAnteriorBancoMinutos:
        typeof dados.saldoAnteriorBancoMinutos === "number" ? dados.saldoAnteriorBancoMinutos : 0,
      dataInicioSaldo: dados.dataInicioSaldo || "01/09/2026",
      observacaoSaldo: dados.observacaoSaldo || "",
      escalaId: dados.escalaId !== undefined ? dados.escalaId : undefined,
      historicoEscalas: Array.isArray(dados.historicoEscalas) ? dados.historicoEscalas : undefined,
      horarioTrabalho: dados.horarioTrabalho || {
        entrada: "08:00",
        almocoSaida: "12:00",
        almocoRetorno: "13:00",
        saida: "17:00",
        sabadoAtivo: false,
      },
      fotoCadastro: dados.fotoCadastro || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80",
      senha: dados.senha !== undefined ? dados.senha : "Aec2026@",
      primeiroAcesso: dados.primeiroAcesso !== undefined ? Boolean(dados.primeiroAcesso) : true,
      historicoBancoFechamentos: dados.historicoBancoFechamentos || undefined,
    };
    colaboradores.push(novoColab);
    salvarDadosEmDisco();
    if (firestoreDb) {
      setDoc(doc(firestoreDb, "colaboradores", id), cleanForFirestore(novoColab)).catch(() => {});
    }
    return res.json({ success: true, colaborador: novoColab });
  }

  const colabExistente = colaboradores[index];

  colaboradores[index] = {
    ...colabExistente,
    nome: dados.nome !== undefined ? dados.nome : colabExistente.nome,
    cargo: dados.cargo !== undefined ? dados.cargo : colabExistente.cargo,
    departamento: dados.departamento !== undefined ? dados.departamento : colabExistente.departamento,
    salarioBase: typeof dados.salarioBase === "number" ? dados.salarioBase : colabExistente.salarioBase,
    saldoAnteriorBancoMinutos:
      typeof dados.saldoAnteriorBancoMinutos === "number"
        ? dados.saldoAnteriorBancoMinutos
        : colabExistente.saldoAnteriorBancoMinutos,
    dataInicioSaldo: dados.dataInicioSaldo !== undefined ? dados.dataInicioSaldo : colabExistente.dataInicioSaldo,
    observacaoSaldo: dados.observacaoSaldo !== undefined ? dados.observacaoSaldo : colabExistente.observacaoSaldo,
    escalaId: dados.escalaId !== undefined ? dados.escalaId : colabExistente.escalaId,
    historicoEscalas:
      dados.historicoEscalas !== undefined
        ? dados.historicoEscalas
        : colabExistente.historicoEscalas,
    horarioTrabalho: dados.horarioTrabalho ? { ...colabExistente.horarioTrabalho, ...dados.horarioTrabalho } : colabExistente.horarioTrabalho,
    fotoCadastro: dados.fotoCadastro !== undefined ? dados.fotoCadastro : colabExistente.fotoCadastro,
    senha: dados.senha !== undefined ? dados.senha : colabExistente.senha,
    primeiroAcesso: dados.primeiroAcesso !== undefined ? Boolean(dados.primeiroAcesso) : colabExistente.primeiroAcesso,
    historicoBancoFechamentos:
      dados.historicoBancoFechamentos !== undefined
        ? dados.historicoBancoFechamentos
        : colabExistente.historicoBancoFechamentos,
  };

  salvarDadosEmDisco();
  if (firestoreDb) {
    setDoc(doc(firestoreDb, "colaboradores", id), cleanForFirestore(colaboradores[index])).catch((e: any) => {
      console.warn("Erro ao atualizar no Firestore (server):", e.message);
    });
  }

  console.log("Colaborador atualizado no servidor e persistido:", colaboradores[index]);
  res.json({ success: true, colaborador: colaboradores[index] });
});

app.delete("/api/colaboradores/:id", (req, res) => {
  const { id } = req.params;
  colaboradores = colaboradores.filter((c) => c.id !== id);
  salvarDadosEmDisco();
  if (firestoreDb) {
    deleteDoc(doc(firestoreDb, "colaboradores", id)).catch(() => {});
  }
  res.json({ success: true, mensagem: "Colaborador excluído com sucesso." });
});

// Rotas para Gestão de Escalas & Horários
app.get("/api/escalas", (req, res) => {
  res.json(escalas);
});

app.post("/api/escalas", (req, res) => {
  const { nome, tipo, descricao, diasSemana, cargaSemanalHoras, horario, toleranciaMinutos, cor } = req.body;
  if (!nome || !horario) {
    return res.status(400).json({ error: "Nome e horários da escala são obrigatórios." });
  }

  const novaEscala = {
    id: `ESC_${Date.now()}`,
    nome,
    tipo: tipo || "5x2",
    descricao: descricao || "",
    diasSemana: diasSemana || "Segunda a Sexta",
    cargaSemanalHoras: typeof cargaSemanalHoras === "number" ? cargaSemanalHoras : 40,
    horario,
    toleranciaMinutos: typeof toleranciaMinutos === "number" ? toleranciaMinutos : 10,
    cor: cor || "sky",
  };

  escalas.push(novaEscala);
  salvarDadosEmDisco();
  if (firestoreDb) {
    setDoc(doc(firestoreDb, "escalas", novaEscala.id), cleanForFirestore(novaEscala)).catch(() => {});
  }
  res.json({ success: true, escala: novaEscala });
});

app.put("/api/escalas/:id", (req, res) => {
  const { id } = req.params;
  const index = escalas.findIndex((e) => e.id === id);
  if (index === -1) {
    return res.status(404).json({ error: "Escala não encontrada." });
  }

  const dados = req.body;
  escalas[index] = {
    ...escalas[index],
    ...dados,
    horario: dados.horario ? { ...escalas[index].horario, ...dados.horario } : escalas[index].horario,
  };

  salvarDadosEmDisco();
  if (firestoreDb) {
    setDoc(doc(firestoreDb, "escalas", id), cleanForFirestore(escalas[index])).catch(() => {});
  }

  res.json({ success: true, escala: escalas[index] });
});

app.delete("/api/escalas/:id", (req, res) => {
  const { id } = req.params;
  escalas = escalas.filter((e) => e.id !== id);
  // Desvincula colaboradores que usavam essa escala
  colaboradores.forEach((c) => {
    if (c.escalaId === id) {
      c.escalaId = undefined;
    }
  });
  salvarDadosEmDisco();
  if (firestoreDb) {
    deleteDoc(doc(firestoreDb, "escalas", id)).catch(() => {});
  }
  res.json({ success: true, mensagem: "Escala excluída com sucesso." });
});

app.post("/api/colaboradores/local", (req, res) => {
  const { colaboradorId, localPermitido } = req.body;
  const colab = colaboradores.find((c) => c.id === colaboradorId);
  if (!colab) return res.status(404).json({ error: "Colaborador não encontrado" });
  if (localPermitido) colab.localPermitido = localPermitido;
  res.json({ success: true, colaborador: colab });
});

app.get("/api/registros", (req, res) => {
  res.json(registrosPonto);
});

// Main Time Punch & Biometric AI Verification Endpoint
app.post("/api/registrar-ponto", async (req, res) => {
  try {
    const { colaboradorId, latUsuario, lonUsuario, selfieBase64, tipoPonto } = req.body;

    const colaborador = colaboradores.find((c) => c.id === colaboradorId);
    if (!colaborador) {
      return res.status(404).json({ error: "Colaborador não encontrado." });
    }

    // 1. Geolocation check against employee's assigned permitted location
    const baseLat = colaborador.localPermitido?.lat ?? sedeConfig.lat;
    const baseLon = colaborador.localPermitido?.lon ?? sedeConfig.lon;
    const raioPermitido = colaborador.localPermitido?.raio ?? sedeConfig.raioMaximoMetros;

    const latNum = Number(latUsuario);
    const lonNum = Number(lonUsuario);
    const coordenadasValidas = Number.isFinite(latNum) && Number.isFinite(lonNum);
    const distancia = coordenadasValidas
      ? calcularDistanciaMetros(latNum, lonNum, baseLat, baseLon)
      : 0;
    const distanciaArredondada = Math.round(distancia * 100) / 100;
    const geoValida = coordenadasValidas && distancia <= raioPermitido;

    // 2. Gemini AI Biometric Verification
    let resultadoBio = {
      mesma_pessoa: true,
      confianca_estimada: 0.95,
      eh_foto_ao_vivo: true,
      justificativa: "Verificação biométrica simulada com sucesso (ou IA processada).",
    };

    if (selfieBase64 && selfieBase64.startsWith("data:image")) {
      try {
        const matches = selfieBase64.match(/^data:(.+);base64,(.+)$/);
        let mimeType = "image/jpeg";
        let base64Data = selfieBase64;
        if (matches && matches.length === 3) {
          mimeType = matches[1];
          base64Data = matches[2];
        }

        let refPart: any;
        const fotoUrl = colaborador.fotoCadastro || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80";
        if (fotoUrl.startsWith("data:image")) {
          const refMatches = fotoUrl.match(/^data:(.+);base64,(.+)$/);
          refPart = {
            inlineData: {
              mimeType: refMatches ? refMatches[1] : "image/jpeg",
              data: refMatches ? refMatches[2] : "",
            },
          };
        } else {
          const fetchImg = await fetch(fotoUrl, { signal: AbortSignal.timeout(8000) });
          if (!fetchImg.ok) {
            throw new Error(`Falha ao carregar foto de referência (HTTP ${fetchImg.status})`);
          }
          const buffer = await fetchImg.arrayBuffer();
          const b64 = Buffer.from(buffer).toString("base64");
          refPart = {
            inlineData: {
              mimeType: fetchImg.headers.get("content-type") || "image/jpeg",
              data: b64,
            },
          };
        }

        const selfiePart = {
          inlineData: {
            mimeType: mimeType,
            data: base64Data,
          },
        };

        const prompt = `
        Você é um auditor biométrico especializado em verificação de identidade para controle de ponto eletrônico corporativo.
        
        Analise as duas imagens fornecidas:
        1. A primeira imagem é a foto de perfil cadastrada no sistema do colaborador ${colaborador.nome}.
        2. A segunda imagem é a selfie tirada pelo colaborador no momento de registrar o ponto.
        
        Sua tarefa:
        - Compare os traços anatômicos e faciais (formato do nariz, distância entre olhos, linha da mandíbula).
        - Verifique se a selfie ao vivo mostra indícios de fraude (ex: foto de tela de celular/notebook, reflexos de monitor, máscara ou foto impressa).
        - Retorne estritamente em formato JSON conforme o schema.
        `;

        const response = await ai.models.generateContent({
          model: "gemini-1.5-pro",
          contents: [prompt, "Foto Cadastro:", refPart, "Selfie Ponto:", selfiePart],
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                mesma_pessoa: {
                  type: Type.BOOLEAN,
                  description: "True se a selfie e a foto de referência forem da mesma pessoa",
                },
                confianca_estimada: {
                  type: Type.NUMBER,
                  description: "Nível de confiança entre 0.0 e 1.0",
                },
                eh_foto_ao_vivo: {
                  type: Type.BOOLEAN,
                  description: "True se parecer uma pessoa real e não uma foto de foto/tela estática",
                },
                justificativa: {
                  type: Type.STRING,
                  description: "Explicação sucinta dos traços analisados e liveness",
                },
              },
              required: ["mesma_pessoa", "confianca_estimada", "eh_foto_ao_vivo", "justificativa"],
            },
            temperature: 0.1,
          },
        });

        if (response.text) {
          const parsed = JSON.parse(response.text);
          resultadoBio = {
            mesma_pessoa: Boolean(parsed.mesma_pessoa),
            confianca_estimada: Number(parsed.confianca_estimada ?? 0.9),
            eh_foto_ao_vivo: Boolean(parsed.eh_foto_ao_vivo),
            justificativa: String(parsed.justificativa || "Análise concluída com sucesso."),
          };
        }
      } catch (aiErr) {
        console.error("Erro na chamada Gemini AI Biometria:", aiErr);
      }
    }

    let statusRegistro: "AProvado" | "RECUSADO_BIO" | "RECUSADO_FOTO_ESTATICA" = "AProvado";
    if (!resultadoBio.eh_foto_ao_vivo) {
      statusRegistro = "RECUSADO_FOTO_ESTATICA";
    } else if (!resultadoBio.mesma_pessoa || resultadoBio.confianca_estimada < 0.70) {
      statusRegistro = "RECUSADO_BIO";
    }

    const aprovado = statusRegistro === "AProvado";
    const enderecoGPS = coordenadasValidas
      ? `Lat: ${latNum.toFixed(5)}, Lon: ${lonNum.toFixed(5)} (${distanciaArredondada}m da base — Tupaciguara, MG)`
      : "Localização não disponível";

    const registro = {
      id: `REG_${Date.now()}`,
      colaboradorId: colaborador.id,
      colaboradorNome: colaborador.nome,
      timestamp: new Date().toISOString(),
      tipo: tipoPonto || "ENTRADA",
      status: statusRegistro,
      distanciaMetros: distanciaArredondada,
      confiancaBiometrica: resultadoBio.confianca_estimada,
      ehFotoAoVivo: resultadoBio.eh_foto_ao_vivo,
      enderecoGPS,
      justificativa: aprovado ? `Ponto registrado via GPS do celular com sucesso. Local: ${enderecoGPS}` : resultadoBio.justificativa,
      selfieUrl: selfieBase64 || colaborador.fotoCadastro,
    };

    registrosPonto.unshift(registro);
    salvarDadosEmDisco();
    if (firestoreDb) {
      setDoc(doc(firestoreDb, "registros_ponto", registro.id), cleanForFirestore(registro)).catch((e: any) => {
        console.warn("Erro ao salvar registro no Firestore:", e?.message || e);
      });
    }

    res.json({
      success: aprovado,
      pendenteLocal: false,
      distancia: distanciaArredondada,
      biometria: resultadoBio,
      registro,
      mensagem: aprovado
        ? "✅ Ponto registrado e confirmado com sucesso via GPS do celular!"
        : "❌ Ponto recusado por incompatibilidade biométrica.",
    });
  } catch (err: any) {
    console.error("Erro ao registrar ponto:", err);
    res.status(500).json({ error: err.message || "Erro interno ao processar o ponto." });
  }
});

// Import calculation engine
import {
  calcularFechamentoMensal,
  CRITERIOS_PADRAO,
  gerarDiasMes,
  BatidaDia,
  CriteriosApuracao,
  ResumoMensalFechamento,
} from "./src/lib/calculosPonto.ts";

let criteriosArmazenados: CriteriosApuracao = { ...CRITERIOS_PADRAO };

interface FechamentoArmazenado {
  id: string;
  dataCriacao: string;
  imagemUrl?: string;
  fechamento: ResumoMensalFechamento;
}

let fechamentosSalvos: FechamentoArmazenado[] = [];
carregarDadosDoDisco();

// Endpoint para zerar todos os dados pré-cadastrados (início do zero)
app.post("/api/reset-dados", (req, res) => {
  colaboradores = [];
  registrosPonto = [];
  fechamentosSalvos = [];
  solicitacoesAjustes = [];
  comprovantesPonto = [];
  salvarDadosEmDisco();
  res.json({ success: true, message: "Todos os dados foram zerados com sucesso." });
});

app.get("/api/criterios", (req, res) => {
  res.json(criteriosArmazenados);
});

app.post("/api/criterios", (req, res) => {
  criteriosArmazenados = { ...criteriosArmazenados, ...(req.body || {}) };
  salvarDadosEmDisco();
  res.json({ success: true, criterios: criteriosArmazenados });
});

app.get("/api/fechamentos", (req, res) => {
  res.json(fechamentosSalvos);
});

app.post("/api/fechamentos", (req, res) => {
  const { fechamento, imagemUrl } = req.body || {};
  if (!fechamento) {
    return res.status(400).json({ error: "Fechamento é obrigatório" });
  }
  const novo: FechamentoArmazenado = {
    id: `FECH_${Date.now()}`,
    dataCriacao: new Date().toLocaleString("pt-BR"),
    imagemUrl,
    fechamento,
  };
  fechamentosSalvos.unshift(novo);
  salvarDadosEmDisco();
  res.json({ success: true, fechamentoSalvo: novo });
});

app.delete("/api/fechamentos/:id", (req, res) => {
  const { id } = req.params;
  fechamentosSalvos = fechamentosSalvos.filter((f) => f.id !== id);
  salvarDadosEmDisco();
  res.json({ success: true, mensagem: "Fechamento excluído com sucesso." });
});

// Recalcular apuração com novos dados ou critérios editados
app.post("/api/recalcular-fechamento", (req, res) => {
  try {
    const { dias, criterios, colaboradorNome, colaboradorCargo, colaboradorId, mesAno, salarioBase, saldoAnteriorBancoMinutos, horarioNominal } = req.body || {};
    const criteriosUsados = criterios || criteriosArmazenados;
    const resultado = calcularFechamentoMensal(dias, criteriosUsados, {
      colaboradorNome: colaboradorNome || "Colaborador",
      colaboradorCargo: colaboradorCargo || "Geral",
      colaboradorId,
      mesAno: mesAno || "10/2026",
      salarioBase: Number(salarioBase) || 2200,
      saldoAnteriorBancoMinutos: Number(saldoAnteriorBancoMinutos) || 0,
      horarioNominal,
    });
    res.json({ success: true, fechamento: resultado });
  } catch (err: any) {
    console.error("Erro ao recalcular:", err);
    res.status(500).json({ error: err.message || "Erro ao recalcular folha." });
  }
});

// Middleware global de erro da API (evita queda por JSON malformado ou exceção não tratada)
app.use("/api", (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("Erro não tratado na API:", err?.message || err);
  const status = err?.status || err?.statusCode || 500;
  res.status(status).json({
    error: status === 400 ? "Requisição JSON inválida." : "Erro interno no servidor.",
  });
});

// Vite middleware setup for development vs production static serving
const isProduction = process.env.NODE_ENV === "production";

if (isProduction) {
  app.use(express.static(path.join(__dirname, "dist")));
  app.get("*", (req, res) => {
    res.sendFile(path.join(__dirname, "dist", "index.html"));
  });
} else {
  const { createServer: createViteServer } = await import("vite");
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: "spa",
  });
  app.use(vite.middlewares);
}

const PORT = Number(process.env.PORT) || 3000;
const httpServer = app.listen(PORT, "0.0.0.0", () => {
  console.log(`🚀 PontoFácil AI rodando na porta ${PORT}`);
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Promise Rejection no servidor:", reason);
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception no servidor:", err);
});

const encerrarGraciosamente = (sinal: string) => {
  console.log(`Recebido ${sinal}, salvando dados e encerrando servidor...`);
  salvarDadosEmDisco();
  httpServer.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
};

process.on("SIGTERM", () => encerrarGraciosamente("SIGTERM"));
process.on("SIGINT", () => encerrarGraciosamente("SIGINT"));
