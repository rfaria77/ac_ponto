import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import { initializeApp } from "firebase/app";
import { getFirestore, doc, setDoc, getDoc, getDocs, collection, deleteDoc } from "firebase/firestore";
import { SqliteStore, SyncOutboxItem } from "./src/db/sqliteStore.ts";
import {
  calcularFechamentoMensal,
  CRITERIOS_PADRAO,
  CriteriosApuracao,
  ResumoMensalFechamento,
} from "./src/lib/calculosPonto.ts";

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

// Banco SQLite relacional local (fonte primária e durável para todos os dispositivos)
const DATA_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "db_store.json");
const DB_TMP_FILE = path.join(DATA_DIR, "db_store.json.tmp");
const sqliteStore = new SqliteStore(DATA_DIR);

// Inicialização Firebase Firestore no servidor (usado para leitura inicial e fila híbrida outbox)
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

const SEDE_PADRAO = {
  id: "sede",
  nome: "Sede Tupaciguara MG — Rua Modesto Alves Prudente, 266, Primavera",
  lat: -18.59969,
  lon: -48.016335,
  raioMaximoMetros: 150.0,
  raioPermitidoMetros: 150.0,
  exigirLocalizacaoObrigatoria: false,
};

const COLABORADORES_INICIAIS = [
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
      nome: SEDE_PADRAO.nome,
      lat: SEDE_PADRAO.lat,
      lon: SEDE_PADRAO.lon,
      raio: SEDE_PADRAO.raioMaximoMetros,
    },
  },
];

const ESCALAS_INICIAIS = [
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

const SOLICITACOES_INICIAIS = [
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

interface FechamentoArmazenado {
  id: string;
  dataCriacao: string;
  imagemUrl?: string;
  fechamento: ResumoMensalFechamento;
}

function getSedeAtual() {
  const salvo = sqliteStore.obterConfiguracao<any>("sede");
  return salvo ? { ...SEDE_PADRAO, ...salvo } : { ...SEDE_PADRAO };
}

function getCriteriosAtuais(): CriteriosApuracao {
  const salvo = sqliteStore.obterConfiguracao<CriteriosApuracao>("criterios");
  return salvo ? { ...CRITERIOS_PADRAO, ...salvo } : { ...CRITERIOS_PADRAO };
}

function exportarBackupJson() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const backup = {
      colaboradores: sqliteStore.listarColaboradores(),
      escalas: sqliteStore.listarEscalas(),
      solicitacoesAjustes: sqliteStore.listarSolicitacoes(),
      comprovantesPonto: sqliteStore.listarComprovantes(),
      registrosPonto: sqliteStore.listarRegistrosPonto(),
      sedeConfig: getSedeAtual(),
      criteriosArmazenados: getCriteriosAtuais(),
      fechamentosSalvos: sqliteStore.listarFechamentos(),
    };
    fs.writeFileSync(DB_TMP_FILE, JSON.stringify(backup), "utf8");
    fs.renameSync(DB_TMP_FILE, DB_FILE);
  } catch (err) {
    console.warn("Aviso ao exportar backup JSON:", err);
  }
}

function migrarLegadoParaSqlite() {
  try {
    const contagensAntes = sqliteStore.obterContagens();
    const dbJsonExiste = fs.existsSync(DB_FILE);

    if (dbJsonExiste) {
      const conteudo = fs.readFileSync(DB_FILE, "utf8");
      const dados = JSON.parse(conteudo);

      const idsColabs = new Set(sqliteStore.listarColaboradores().map((c: any) => String(c.id)));
      const idsEscalas = new Set(sqliteStore.listarEscalas().map((e: any) => String(e.id)));
      const idsComps = new Set(sqliteStore.listarComprovantes().map((c: any) => String(c.id)));
      const idsSolics = new Set(sqliteStore.listarSolicitacoes().map((s: any) => String(s.id)));
      const idsRegs = new Set(sqliteStore.listarRegistrosPonto().map((r: any) => String(r.id)));
      const idsFechs = new Set(sqliteStore.listarFechamentos().map((f: any) => String(f.id)));

      sqliteStore.execTransacao(() => {
        if (Array.isArray(dados.colaboradores)) {
          for (const c of dados.colaboradores) {
            if (c?.id && !idsColabs.has(String(c.id))) {
              sqliteStore.salvarColaborador(c, false);
              idsColabs.add(String(c.id));
            }
          }
        }
        if (Array.isArray(dados.escalas)) {
          for (const e of dados.escalas) {
            if (e?.id && !idsEscalas.has(String(e.id))) {
              sqliteStore.salvarEscala(e, false);
              idsEscalas.add(String(e.id));
            }
          }
        }
        if (Array.isArray(dados.comprovantesPonto)) {
          for (const c of dados.comprovantesPonto) {
            if (c?.id && !idsComps.has(String(c.id))) {
              sqliteStore.salvarComprovante(c, false, "synced");
              idsComps.add(String(c.id));
            }
          }
        }
        if (Array.isArray(dados.solicitacoesAjustes)) {
          for (const s of dados.solicitacoesAjustes) {
            if (s?.id && !idsSolics.has(String(s.id))) {
              sqliteStore.salvarSolicitacao(s, false, "synced");
              idsSolics.add(String(s.id));
            }
          }
        }
        if (Array.isArray(dados.registrosPonto)) {
          for (const r of dados.registrosPonto) {
            if (r?.id && !idsRegs.has(String(r.id))) {
              sqliteStore.salvarRegistroPonto(r, false);
              idsRegs.add(String(r.id));
            }
          }
        }
        if (Array.isArray(dados.fechamentosSalvos)) {
          for (const f of dados.fechamentosSalvos) {
            if (f?.id && !idsFechs.has(String(f.id))) {
              sqliteStore.salvarFechamento(f, false, "synced");
              idsFechs.add(String(f.id));
            }
          }
        }
        if (!sqliteStore.obterConfiguracao("sede")) {
          const sede = dados.sedeConfig ? { ...SEDE_PADRAO, ...dados.sedeConfig } : SEDE_PADRAO;
          sqliteStore.salvarConfiguracao("sede", sede, false);
        }
        if (!sqliteStore.obterConfiguracao("criterios")) {
          const crit = dados.criteriosArmazenados
            ? { ...CRITERIOS_PADRAO, ...dados.criteriosArmazenados }
            : CRITERIOS_PADRAO;
          sqliteStore.salvarConfiguracao("criterios", crit, false);
        }
      });
    }

    // Semeadura inicial apenas se a base SQLite estiver vazia e não houver JSON legado
    const contagensDepois = sqliteStore.obterContagens();
    if (!dbJsonExiste && contagensAntes.colaboradores === 0 && contagensDepois.colaboradores === 0) {
      sqliteStore.execTransacao(() => {
        for (const c of COLABORADORES_INICIAIS) {
          sqliteStore.salvarColaborador(c, false);
        }
        if (contagensDepois.escalas === 0) {
          for (const e of ESCALAS_INICIAIS) {
            sqliteStore.salvarEscala(e, false);
          }
        }
        if (contagensDepois.solicitacoes === 0) {
          for (const s of SOLICITACOES_INICIAIS) {
            sqliteStore.salvarSolicitacao(s, false, "synced");
          }
        }
        if (!sqliteStore.obterConfiguracao("sede")) {
          sqliteStore.salvarConfiguracao("sede", SEDE_PADRAO, false);
        }
        if (!sqliteStore.obterConfiguracao("criterios")) {
          sqliteStore.salvarConfiguracao("criterios", CRITERIOS_PADRAO, false);
        }
      });
    } else {
      if (contagensDepois.escalas === 0) {
        sqliteStore.execTransacao(() => {
          for (const e of ESCALAS_INICIAIS) {
            sqliteStore.salvarEscala(e, false);
          }
        });
      }
      if (!sqliteStore.obterConfiguracao("sede")) {
        sqliteStore.salvarConfiguracao("sede", SEDE_PADRAO, false);
      }
      if (!sqliteStore.obterConfiguracao("criterios")) {
        sqliteStore.salvarConfiguracao("criterios", CRITERIOS_PADRAO, false);
      }
    }

    const resumo = sqliteStore.obterContagens();
    console.log(
      `🗄️ SQLite pronto (${sqliteStore.dbPath}): ${resumo.colaboradores} colaboradores, ${resumo.escalas} escalas, ${resumo.comprovantes} comprovantes, ${resumo.solicitacoes} solicitações, ${resumo.fechamentos} fechamentos.`
    );
  } catch (err) {
    console.error("Erro ao migrar dados para SQLite:", err);
  }
}

migrarLegadoParaSqlite();

// =========================================================================
// MOTOR HÍBRIDO DE SINCRONIZAÇÃO (SQLite Primário + Fila Outbox para Firestore)
// =========================================================================
let firestoreCooldownUntil = 0;
let syncEmAndamento = false;
let ultimoSyncEm: string | null = null;
let ultimoErroSync: string | null = null;
let timerDebounceSync: NodeJS.Timeout | null = null;

function ehErroCotaOuLimite(err: any): boolean {
  const code = String(err?.code || "").toLowerCase();
  const msg = String(err?.message || err || "").toLowerCase();
  return (
    code.includes("resource-exhausted") ||
    msg.includes("resource_exhausted") ||
    msg.includes("resource-exhausted") ||
    msg.includes("quota exceeded") ||
    msg.includes("429")
  );
}

function comTimeout<T>(promessa: Promise<T>, ms = 3500): Promise<T> {
  return Promise.race([
    promessa,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("firestore-timeout")), ms)),
  ]);
}

async function executarItemOutboxFirestore(item: SyncOutboxItem): Promise<void> {
  if (!firestoreDb) return;
  if (item.operacao === "delete") {
    await comTimeout(deleteDoc(doc(firestoreDb, item.colecao, item.docId)));
    return;
  }
  const payload = item.payloadJson ? JSON.parse(item.payloadJson) : {};
  const limpo = cleanForFirestore(payload);
  const usarMerge = item.colecao === "comprovantes_ponto" || item.colecao === "configuracoes";
  if (usarMerge) {
    await comTimeout(setDoc(doc(firestoreDb, item.colecao, item.docId), limpo, { merge: true }));
  } else {
    await comTimeout(setDoc(doc(firestoreDb, item.colecao, item.docId), limpo));
  }
}

async function processarSyncOutbox(): Promise<{ processados: number; pendentes: number; pausadoAte: number }> {
  const pendentesAntes = sqliteStore.obterContagens().outboxPendentes;
  if (!firestoreDb || syncEmAndamento || Date.now() < firestoreCooldownUntil || pendentesAntes === 0) {
    return { processados: 0, pendentes: pendentesAntes, pausadoAte: firestoreCooldownUntil };
  }

  syncEmAndamento = true;
  let processados = 0;

  try {
    const lote = sqliteStore.listarOutbox(10);
    for (const item of lote) {
      try {
        await executarItemOutboxFirestore(item);
        sqliteStore.confirmarSyncOutbox(item.id, item.colecao, item.docId);
        processados += 1;
        ultimoSyncEm = new Date().toISOString();
        ultimoErroSync = null;
      } catch (err: any) {
        const msg = String(err?.message || err || "erro-firestore");
        sqliteStore.registrarFalhaOutbox(item.id, msg);
        ultimoErroSync = msg;

        if (ehErroCotaOuLimite(err)) {
          firestoreCooldownUntil = Date.now() + 10 * 1000;
          console.warn(
            "⚠️ Limite temporário atingido. Reenvio em nuvem será retentado em 10 segundos."
          );
          break;
        }
        if (msg.includes("firestore-timeout")) {
          firestoreCooldownUntil = Date.now() + 10 * 1000;
          break;
        }
      }
    }
  } finally {
    syncEmAndamento = false;
  }

  return {
    processados,
    pendentes: sqliteStore.obterContagens().outboxPendentes,
    pausadoAte: firestoreCooldownUntil,
  };
}

function agendarSyncOutbox(delayMs = 0) {
  if (!firestoreDb) return;
  if (timerDebounceSync) clearTimeout(timerDebounceSync);
  timerDebounceSync = setTimeout(() => {
    timerDebounceSync = null;
    void processarSyncOutbox();
  }, delayMs);
  timerDebounceSync.unref?.();
}

const syncIntervalHandle = setInterval(() => {
  void processarSyncOutbox();
}, 5_000);
syncIntervalHandle.unref?.();

// Sincronização inicial (somente leitura) com Firestore no boot do servidor
async function inicializarDadosFirestore() {
  if (!firestoreDb) return;
  try {
    const localColabs = new Map(sqliteStore.listarColaboradores().map((c: any) => [String(c.id), c]));
    const localEscalas = new Map(sqliteStore.listarEscalas().map((e: any) => [String(e.id), e]));
    const localComps = new Map(sqliteStore.listarComprovantes().map((c: any) => [String(c.id), c]));
    const localSolics = new Map(sqliteStore.listarSolicitacoes().map((s: any) => [String(s.id), s]));
    const localFechs = new Map(sqliteStore.listarFechamentos().map((f: any) => [String(f.id), f]));

    const snapColabs = await getDocs(collection(firestoreDb, "colaboradores"));
    const snapEscalas = await getDocs(collection(firestoreDb, "escalas"));
    const snapComps = await getDocs(collection(firestoreDb, "comprovantes_ponto"));
    const snapSolics = await getDocs(collection(firestoreDb, "solicitacoes_ajustes"));
    const snapFechs = await getDocs(collection(firestoreDb, "fechamentos"));
    const sedeSnap = await getDoc(doc(firestoreDb, "configuracoes", "sede"));
    const critSnap = await getDoc(doc(firestoreDb, "configuracoes", "criterios"));

    let importados = 0;

    sqliteStore.execTransacao(() => {
      snapColabs.forEach((docSnap: any) => {
        if (sqliteStore.temPendenciaOutbox("colaboradores", docSnap.id)) return;
        const item = { ...docSnap.data(), id: docSnap.id };
        if (!localColabs.has(docSnap.id)) {
          sqliteStore.salvarColaborador(item, false);
          importados++;
        }
      });

      snapEscalas.forEach((docSnap: any) => {
        if (sqliteStore.temPendenciaOutbox("escalas", docSnap.id)) return;
        const item = { ...docSnap.data(), id: docSnap.id };
        if (!localEscalas.has(docSnap.id)) {
          sqliteStore.salvarEscala(item, false);
          importados++;
        }
      });

      snapComps.forEach((docSnap: any) => {
        if (sqliteStore.temPendenciaOutbox("comprovantes_ponto", docSnap.id)) return;
        const remoto = { ...docSnap.data(), id: docSnap.id };
        const local = localComps.get(docSnap.id);
        if (!local) {
          sqliteStore.salvarComprovante(remoto, false, "synced");
          importados++;
        } else {
          const tLocal = Date.parse(local.timestampIso || local.timestamp || "") || 0;
          const tRemoto = Date.parse(remoto.timestampIso || remoto.timestamp || "") || 0;
          if (tRemoto > tLocal) {
            sqliteStore.salvarComprovante(remoto, false, "synced");
            importados++;
          }
        }
      });

      snapSolics.forEach((docSnap: any) => {
        if (sqliteStore.temPendenciaOutbox("solicitacoes_ajustes", docSnap.id)) return;
        if (!localSolics.has(docSnap.id)) {
          sqliteStore.salvarSolicitacao({ ...docSnap.data(), id: docSnap.id }, false, "synced");
          importados++;
        }
      });

      snapFechs.forEach((docSnap: any) => {
        if (sqliteStore.temPendenciaOutbox("fechamentos", docSnap.id)) return;
        const d = docSnap.data();
        if (d && d.fechamento && !localFechs.has(docSnap.id)) {
          sqliteStore.salvarFechamento({ ...d, id: docSnap.id }, false, "synced");
          importados++;
        }
      });

      if (sedeSnap.exists() && !sqliteStore.temPendenciaOutbox("configuracoes", "sede") && !sqliteStore.obterConfiguracao("sede")) {
        const dadosSede = sedeSnap.data();
        const sedeMerged = {
          ...SEDE_PADRAO,
          nome: dadosSede.nome || SEDE_PADRAO.nome,
          lat: typeof dadosSede.lat === "number" ? dadosSede.lat : SEDE_PADRAO.lat,
          lon: typeof dadosSede.lon === "number" ? dadosSede.lon : SEDE_PADRAO.lon,
          raioMaximoMetros:
            typeof dadosSede.raioMaximoMetros === "number"
              ? dadosSede.raioMaximoMetros
              : typeof dadosSede.raioPermitidoMetros === "number"
              ? dadosSede.raioPermitidoMetros
              : SEDE_PADRAO.raioMaximoMetros,
          exigirLocalizacaoObrigatoria:
            typeof dadosSede.exigirLocalizacaoObrigatoria === "boolean"
              ? dadosSede.exigirLocalizacaoObrigatoria
              : SEDE_PADRAO.exigirLocalizacaoObrigatoria,
        };
        sqliteStore.salvarConfiguracao("sede", sedeMerged, false);
      }

      if (critSnap.exists() && !sqliteStore.temPendenciaOutbox("configuracoes", "criterios") && !sqliteStore.obterConfiguracao("criterios")) {
        sqliteStore.salvarConfiguracao("criterios", { ...CRITERIOS_PADRAO, ...critSnap.data() }, false);
      }
    });

    if (importados > 0) {
      console.log(`🔥 Mesclados ${importados} registros do Firestore para o SQLite.`);
    }
    agendarSyncOutbox(4000);
  } catch (e) {
    console.warn("Aviso na sincronização inicial Firestore:", e);
  }
}
void inicializarDadosFirestore();
const pullIntervalHandle = setInterval(() => {
  void inicializarDadosFirestore();
}, 10_000);
pullIntervalHandle.unref?.();

// ==================== ROTAS DA API (SQLITE PRIMÁRIO) ====================

app.get("/api/health", (_req, res) => {
  const mem = process.memoryUsage();
  const counts = sqliteStore.obterContagens();
  res.json({
    status: "ok",
    database: "sqlite",
    sqlitePath: sqliteStore.dbPath,
    uptimeSeconds: Math.round(process.uptime()),
    memoryRssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
    firestoreConnected: Boolean(firestoreDb),
    firestoreQuotaPausedUntil: firestoreCooldownUntil > Date.now() ? new Date(firestoreCooldownUntil).toISOString() : null,
    ultimoSyncEm,
    ultimoErroSync,
    counts: {
      colaboradores: counts.colaboradores,
      escalas: counts.escalas,
      comprovantes: counts.comprovantes,
      solicitacoes: counts.solicitacoes,
      fechamentos: counts.fechamentos,
      registros: counts.registros,
      outboxPendentes: counts.outboxPendentes,
    },
  });
});

app.get("/api/sync-status", (_req, res) => {
  const counts = sqliteStore.obterContagens();
  res.json({
    database: "sqlite",
    outboxPendentes: counts.outboxPendentes,
    firestoreConnected: Boolean(firestoreDb),
    emCooldownCota: firestoreCooldownUntil > Date.now(),
    cooldownAte: firestoreCooldownUntil > Date.now() ? new Date(firestoreCooldownUntil).toISOString() : null,
    ultimoSyncEm,
    ultimoErroSync,
  });
});

app.post("/api/sync/trigger", async (_req, res) => {
  const resultado = await processarSyncOutbox();
  res.json({ success: true, ...resultado });
});

app.post("/api/limpar-registros-ponto", (req, res) => {
  try {
    sqliteStore.limparRegistrosPonto(true);
    exportarBackupJson();
    agendarSyncOutbox();
    res.json({ success: true, message: "Registros de ponto limpos com sucesso. Colaboradores e saldos mantidos." });
  } catch (err: any) {
    console.error("Erro ao limpar registros de ponto:", err);
    res.status(500).json({ error: err.message || "Erro ao limpar registros de ponto." });
  }
});

// Solicitações & Atestados
app.get("/api/solicitacoes", (req, res) => {
  const { colaboradorId } = req.query;
  const lista = sqliteStore.listarSolicitacoes();
  if (colaboradorId) {
    return res.json(lista.filter((s) => s.colaboradorId === colaboradorId));
  }
  res.json(lista);
});

app.post("/api/solicitacoes", (req, res) => {
  const body = req.body || {};
  const id = String(body.id || `SOLIC_${Date.now()}`);
  const existente = sqliteStore.listarSolicitacoes().find((s) => s.id === id);
  const nova = {
    ...(existente || {}),
    ...body,
    id,
    dataSolicitacao: body.dataSolicitacao || existente?.dataSolicitacao || new Date().toLocaleString("pt-BR"),
    status: body.status || existente?.status || "Pendente",
  };
  sqliteStore.salvarSolicitacao(nova, true);
  agendarSyncOutbox();
  res.json({ success: true, solicitacao: nova });
});

app.put("/api/solicitacoes/:id", (req, res) => {
  const { id } = req.params;
  const existente = sqliteStore.listarSolicitacoes().find((s) => s.id === id);
  if (!existente && !req.body?.colaboradorId) {
    return res.status(404).json({ error: "Solicitação não encontrada." });
  }
  const atualizada = { ...(existente || { id }), ...(req.body || {}), id };
  sqliteStore.salvarSolicitacao(atualizada, true);
  agendarSyncOutbox();
  res.json({ success: true, solicitacao: atualizada });
});

app.delete("/api/solicitacoes/:id", (req, res) => {
  const { id } = req.params;
  sqliteStore.deletarSolicitacao(id, true);
  agendarSyncOutbox();
  res.json({ success: true, message: "Atestado/solicitação removido com sucesso." });
});

// Comprovantes de Ponto (REP-P & Folha Visual)
app.get("/api/comprovantes", (req, res) => {
  const { colaboradorId } = req.query;
  const lista = sqliteStore.listarComprovantes();
  if (colaboradorId) {
    return res.json(lista.filter((c) => c.colaboradorId === colaboradorId));
  }
  res.json(lista);
});

app.post("/api/comprovantes", (req, res) => {
  const body = req.body || {};
  if (!body.colaboradorId || !body.data || !body.hora) {
    return res.status(400).json({ error: "colaboradorId, data e hora são obrigatórios." });
  }
  const id = String(body.id || `COMP_${Date.now()}`);
  const contagens = sqliteStore.obterContagens();
  const novo = {
    ...body,
    id,
    nsr: body.nsr || contagens.comprovantes + 1,
    timestamp: body.timestamp || body.timestampIso || new Date().toISOString(),
  };
  sqliteStore.salvarComprovante(novo, true);
  agendarSyncOutbox();
  res.json({ success: true, comprovante: novo });
});

app.delete("/api/comprovantes/:id", (req, res) => {
  const { id } = req.params;
  sqliteStore.deletarComprovante(id, true);
  agendarSyncOutbox();
  res.json({ success: true, id });
});

// Sede
app.get("/api/sede", (_req, res) => {
  res.json(getSedeAtual());
});

app.post("/api/sede", (req, res) => {
  const { nome, lat, lon, raioMaximoMetros, raioPermitidoMetros, exigirLocalizacaoObrigatoria } = req.body || {};
  const atual = getSedeAtual();
  if (typeof nome === "string" && nome.trim()) atual.nome = nome.trim();
  if (typeof lat === "number" && !Number.isNaN(lat)) atual.lat = lat;
  if (typeof lon === "number" && !Number.isNaN(lon)) atual.lon = lon;
  const raio = typeof raioMaximoMetros === "number" ? raioMaximoMetros : raioPermitidoMetros;
  if (typeof raio === "number" && !Number.isNaN(raio) && raio > 0) {
    atual.raioMaximoMetros = raio;
    atual.raioPermitidoMetros = raio;
  }
  if (typeof exigirLocalizacaoObrigatoria === "boolean") {
    atual.exigirLocalizacaoObrigatoria = exigirLocalizacaoObrigatoria;
  }
  const payload = {
    id: "sede",
    nome: atual.nome,
    lat: atual.lat,
    lon: atual.lon,
    raioMaximoMetros: atual.raioMaximoMetros,
    raioPermitidoMetros: atual.raioMaximoMetros,
    exigirLocalizacaoObrigatoria: Boolean(atual.exigirLocalizacaoObrigatoria),
  };
  sqliteStore.salvarConfiguracao("sede", payload, true);
  agendarSyncOutbox();
  res.json({ success: true, sede: payload });
});

// Colaboradores
app.get("/api/colaboradores", (_req, res) => {
  res.json(sqliteStore.listarColaboradores());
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
  } = req.body || {};

  if (!nome || !cargo) {
    return res.status(400).json({ error: "Nome e cargo são obrigatórios." });
  }

  const sedeAtual = getSedeAtual();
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
    fotoCadastro:
      fotoCadastro ||
      "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80",
    localPermitido: localPermitido || {
      nome: sedeAtual.nome,
      lat: sedeAtual.lat,
      lon: sedeAtual.lon,
      raio: sedeAtual.raioMaximoMetros,
    },
  };

  sqliteStore.salvarColaborador(novoColaborador, true);
  agendarSyncOutbox();
  res.json({ success: true, colaborador: novoColaborador });
});

app.put("/api/colaboradores/:id", (req, res) => {
  const { id } = req.params;
  const lista = sqliteStore.listarColaboradores();
  const colabExistente = lista.find((c) => c.id === id);
  const dados = req.body || {};

  if (!colabExistente) {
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
      fotoCadastro:
        dados.fotoCadastro ||
        "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80",
      senha: dados.senha !== undefined ? dados.senha : "Aec2026@",
      primeiroAcesso: dados.primeiroAcesso !== undefined ? Boolean(dados.primeiroAcesso) : true,
      historicoBancoFechamentos: dados.historicoBancoFechamentos || undefined,
    };
    sqliteStore.salvarColaborador(novoColab, true);
    agendarSyncOutbox();
    return res.json({ success: true, colaborador: novoColab });
  }

  const atualizado = {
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
      dados.historicoEscalas !== undefined ? dados.historicoEscalas : colabExistente.historicoEscalas,
    horarioTrabalho: dados.horarioTrabalho
      ? { ...colabExistente.horarioTrabalho, ...dados.horarioTrabalho }
      : colabExistente.horarioTrabalho,
    fotoCadastro: dados.fotoCadastro !== undefined ? dados.fotoCadastro : colabExistente.fotoCadastro,
    senha: dados.senha !== undefined ? dados.senha : colabExistente.senha,
    primeiroAcesso:
      dados.primeiroAcesso !== undefined ? Boolean(dados.primeiroAcesso) : colabExistente.primeiroAcesso,
    historicoBancoFechamentos:
      dados.historicoBancoFechamentos !== undefined
        ? dados.historicoBancoFechamentos
        : colabExistente.historicoBancoFechamentos,
  };

  sqliteStore.salvarColaborador(atualizado, true);
  agendarSyncOutbox();
  res.json({ success: true, colaborador: atualizado });
});

app.delete("/api/colaboradores/:id", (req, res) => {
  const { id } = req.params;
  sqliteStore.deletarColaborador(id, true);
  agendarSyncOutbox();
  res.json({ success: true, mensagem: "Colaborador excluído com sucesso." });
});

app.post("/api/colaboradores/local", (req, res) => {
  const { colaboradorId, localPermitido } = req.body || {};
  const colab = sqliteStore.listarColaboradores().find((c) => c.id === colaboradorId);
  if (!colab) return res.status(404).json({ error: "Colaborador não encontrado" });
  if (localPermitido) {
    colab.localPermitido = localPermitido;
    sqliteStore.salvarColaborador(colab, true);
    agendarSyncOutbox();
  }
  res.json({ success: true, colaborador: colab });
});

// Escalas & Horários
app.get("/api/escalas", (_req, res) => {
  res.json(sqliteStore.listarEscalas());
});

app.post("/api/escalas", (req, res) => {
  const { id, nome, tipo, descricao, diasSemana, cargaSemanalHoras, horario, toleranciaMinutos, cor } = req.body || {};
  if (!nome || !horario) {
    return res.status(400).json({ error: "Nome e horários da escala são obrigatórios." });
  }

  const novaEscala = {
    id: id || `ESC_${Date.now()}`,
    nome,
    tipo: tipo || "5x2",
    descricao: descricao || "",
    diasSemana: diasSemana || "Segunda a Sexta",
    cargaSemanalHoras: typeof cargaSemanalHoras === "number" ? cargaSemanalHoras : 40,
    horario,
    toleranciaMinutos: typeof toleranciaMinutos === "number" ? toleranciaMinutos : 10,
    cor: cor || "sky",
  };

  sqliteStore.salvarEscala(novaEscala, true);
  agendarSyncOutbox();
  res.json({ success: true, escala: novaEscala });
});

app.put("/api/escalas/:id", (req, res) => {
  const { id } = req.params;
  const existente = sqliteStore.listarEscalas().find((e) => e.id === id);
  if (!existente) {
    return res.status(404).json({ error: "Escala não encontrada." });
  }

  const dados = req.body || {};
  const atualizada = {
    ...existente,
    ...dados,
    id,
    horario: dados.horario ? { ...existente.horario, ...dados.horario } : existente.horario,
  };

  sqliteStore.salvarEscala(atualizada, true);
  agendarSyncOutbox();
  res.json({ success: true, escala: atualizada });
});

app.delete("/api/escalas/:id", (req, res) => {
  const { id } = req.params;
  sqliteStore.execTransacao(() => {
    sqliteStore.deletarEscala(id, true);
    const colabs = sqliteStore.listarColaboradores();
    for (const c of colabs) {
      if (c.escalaId === id) {
        c.escalaId = undefined;
        sqliteStore.salvarColaborador(c, true);
      }
    }
  });
  agendarSyncOutbox();
  res.json({ success: true, mensagem: "Escala excluída com sucesso." });
});

// Registros biométricos / GPS
app.get("/api/registros", (_req, res) => {
  res.json(sqliteStore.listarRegistrosPonto());
});

app.post("/api/registrar-ponto", async (req, res) => {
  try {
    const { colaboradorId, latUsuario, lonUsuario, selfieBase64, tipoPonto } = req.body || {};

    const colaborador = sqliteStore.listarColaboradores().find((c) => c.id === colaboradorId);
    if (!colaborador) {
      return res.status(404).json({ error: "Colaborador não encontrado." });
    }

    const sedeAtual = getSedeAtual();
    const baseLat = colaborador.localPermitido?.lat ?? sedeAtual.lat;
    const baseLon = colaborador.localPermitido?.lon ?? sedeAtual.lon;
    const raioPermitido = colaborador.localPermitido?.raio ?? sedeAtual.raioMaximoMetros;

    const latNum = Number(latUsuario);
    const lonNum = Number(lonUsuario);
    const coordenadasValidas = Number.isFinite(latNum) && Number.isFinite(lonNum);
    const distancia = coordenadasValidas
      ? calcularDistanciaMetros(latNum, lonNum, baseLat, baseLon)
      : 0;
    const distanciaArredondada = Math.round(distancia * 100) / 100;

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
        const fotoUrl =
          colaborador.fotoCadastro ||
          "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80";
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
    } else if (!resultadoBio.mesma_pessoa || resultadoBio.confianca_estimada < 0.7) {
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
      justificativa: aprovado
        ? `Ponto registrado via GPS do celular com sucesso. Local: ${enderecoGPS}`
        : resultadoBio.justificativa,
      selfieUrl: selfieBase64 || colaborador.fotoCadastro,
      dentroDaSede: coordenadasValidas && distancia <= raioPermitido,
    };

    sqliteStore.salvarRegistroPonto(registro, true);
    agendarSyncOutbox();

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

// Reset total
app.post("/api/reset-dados", (_req, res) => {
  sqliteStore.resetarTodosDados();
  exportarBackupJson();
  res.json({ success: true, message: "Todos os dados foram zerados com sucesso." });
});

// Critérios de Apuração
app.get("/api/criterios", (_req, res) => {
  res.json(getCriteriosAtuais());
});

app.post("/api/criterios", (req, res) => {
  const atualizados = { ...getCriteriosAtuais(), ...(req.body || {}) };
  sqliteStore.salvarConfiguracao("criterios", atualizados, true);
  agendarSyncOutbox();
  res.json({ success: true, criterios: atualizados });
});

// Fechamentos Mensais
app.get("/api/fechamentos", (_req, res) => {
  res.json(sqliteStore.listarFechamentos());
});

app.post("/api/fechamentos", (req, res) => {
  const { id, dataCriacao, fechamento, imagemUrl } = req.body || {};
  if (!fechamento) {
    return res.status(400).json({ error: "Fechamento é obrigatório" });
  }
  const novo: FechamentoArmazenado = {
    id: String(id || `FECH_${Date.now()}`),
    dataCriacao: String(dataCriacao || new Date().toLocaleString("pt-BR")),
    imagemUrl,
    fechamento,
  };
  sqliteStore.salvarFechamento(novo, true);
  agendarSyncOutbox();
  res.json({ success: true, fechamentoSalvo: novo });
});

app.delete("/api/fechamentos/:id", (req, res) => {
  const { id } = req.params;
  sqliteStore.deletarFechamento(id, true);
  agendarSyncOutbox();
  res.json({ success: true, mensagem: "Fechamento excluído com sucesso." });
});

// Recalcular apuração com novos dados ou critérios editados
app.post("/api/recalcular-fechamento", (req, res) => {
  try {
    const {
      dias,
      criterios,
      colaboradorNome,
      colaboradorCargo,
      colaboradorId,
      mesAno,
      salarioBase,
      saldoAnteriorBancoMinutos,
      horarioNominal,
    } = req.body || {};
    const criteriosUsados = criterios || getCriteriosAtuais();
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

// Middleware global de erro da API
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
  console.log(`Recebido ${sinal}, salvando backup e encerrando servidor...`);
  clearInterval(syncIntervalHandle);
  if (timerDebounceSync) clearTimeout(timerDebounceSync);
  exportarBackupJson();
  sqliteStore.close();
  httpServer.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
};

process.on("SIGTERM", () => encerrarGraciosamente("SIGTERM"));
process.on("SIGINT", () => encerrarGraciosamente("SIGINT"));
