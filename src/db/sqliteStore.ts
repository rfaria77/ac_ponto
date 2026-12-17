import { DatabaseSync } from "node:sqlite";
import fs from "fs";
import path from "path";

export type OutboxOperacao = "upsert" | "delete";

export interface SyncOutboxItem {
  id: string;
  colecao: string;
  docId: string;
  operacao: OutboxOperacao;
  payloadJson: string | null;
  tentativas: number;
  ultimoErro: string | null;
  updatedAt: string;
}

export class SqliteStore {
  private db: DatabaseSync;
  public readonly dbPath: string;

  constructor(dataDir: string) {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    this.dbPath = path.join(dataDir, "ponto.sqlite");
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA synchronous = NORMAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.inicializarSchema();
  }

  private inicializarSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS colaboradores (
        id TEXT PRIMARY KEY,
        nome TEXT NOT NULL,
        cargo TEXT NOT NULL,
        departamento TEXT,
        salario_base REAL,
        escala_id TEXT,
        dados_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS escalas (
        id TEXT PRIMARY KEY,
        nome TEXT NOT NULL,
        tipo TEXT,
        carga_semanal_horas REAL,
        dados_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS comprovantes_ponto (
        id TEXT PRIMARY KEY,
        colaborador_id TEXT NOT NULL,
        data TEXT NOT NULL,
        hora TEXT NOT NULL,
        tipo_batida TEXT NOT NULL,
        nsr INTEGER,
        timestamp_iso TEXT,
        origem TEXT,
        dados_json TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_comprovantes_colab_data
        ON comprovantes_ponto (colaborador_id, data);

      CREATE TABLE IF NOT EXISTS solicitacoes_ajustes (
        id TEXT PRIMARY KEY,
        colaborador_id TEXT NOT NULL,
        tipo TEXT NOT NULL,
        data_ocorrencia TEXT NOT NULL,
        status TEXT NOT NULL,
        dados_json TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_solicitacoes_colab
        ON solicitacoes_ajustes (colaborador_id, status);

      CREATE TABLE IF NOT EXISTS registros_ponto (
        id TEXT PRIMARY KEY,
        colaborador_id TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        tipo TEXT NOT NULL,
        status TEXT NOT NULL,
        dados_json TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fechamentos (
        id TEXT PRIMARY KEY,
        colaborador_id TEXT,
        mes_ano TEXT,
        data_criacao TEXT,
        dados_json TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS configuracoes (
        chave TEXT PRIMARY KEY,
        dados_json TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sync_outbox (
        id TEXT PRIMARY KEY,
        colecao TEXT NOT NULL,
        doc_id TEXT NOT NULL,
        operacao TEXT NOT NULL,
        payload_json TEXT,
        tentativas INTEGER NOT NULL DEFAULT 0,
        ultimo_erro TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sync_outbox_updated
        ON sync_outbox (updated_at);
    `);
  }

  public execTransacao<T>(fn: () => T): T {
    this.db.exec("BEGIN");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  // ==================== LEITURAS ====================
  public listarColaboradores(): any[] {
    const rows = this.db
      .prepare("SELECT dados_json FROM colaboradores ORDER BY rowid ASC")
      .all() as Array<{ dados_json: string }>;
    return rows.map((r) => JSON.parse(r.dados_json));
  }

  public listarEscalas(): any[] {
    const rows = this.db
      .prepare("SELECT dados_json FROM escalas ORDER BY rowid ASC")
      .all() as Array<{ dados_json: string }>;
    return rows.map((r) => JSON.parse(r.dados_json));
  }

  public listarComprovantes(): any[] {
    const rows = this.db
      .prepare("SELECT dados_json FROM comprovantes_ponto ORDER BY COALESCE(timestamp_iso, updated_at) DESC, rowid DESC")
      .all() as Array<{ dados_json: string }>;
    return rows.map((r) => JSON.parse(r.dados_json));
  }

  public listarSolicitacoes(): any[] {
    const rows = this.db
      .prepare("SELECT dados_json FROM solicitacoes_ajustes ORDER BY updated_at DESC, rowid DESC")
      .all() as Array<{ dados_json: string }>;
    return rows.map((r) => JSON.parse(r.dados_json));
  }

  public listarRegistrosPonto(): any[] {
    const rows = this.db
      .prepare("SELECT dados_json FROM registros_ponto ORDER BY timestamp DESC, rowid DESC")
      .all() as Array<{ dados_json: string }>;
    return rows.map((r) => JSON.parse(r.dados_json));
  }

  public listarFechamentos(): any[] {
    const rows = this.db
      .prepare("SELECT dados_json FROM fechamentos ORDER BY updated_at DESC, rowid DESC")
      .all() as Array<{ dados_json: string }>;
    return rows.map((r) => JSON.parse(r.dados_json));
  }

  public obterConfiguracao<T = any>(chave: string): T | null {
    const row = this.db
      .prepare("SELECT dados_json FROM configuracoes WHERE chave = ?")
      .get(chave) as { dados_json: string } | undefined;
    return row ? (JSON.parse(row.dados_json) as T) : null;
  }

  public obterContagens(): Record<string, number> {
    const count = (table: string) => {
      const r = this.db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get() as { total: number };
      return Number(r?.total || 0);
    };
    return {
      colaboradores: count("colaboradores"),
      escalas: count("escalas"),
      comprovantes: count("comprovantes_ponto"),
      solicitacoes: count("solicitacoes_ajustes"),
      fechamentos: count("fechamentos"),
      registros: count("registros_ponto"),
      outboxPendentes: count("sync_outbox"),
    };
  }

  // ==================== ESCRITAS ====================
  public salvarColaborador(colab: any, enfileirarSync = true) {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO colaboradores (id, nome, cargo, departamento, salario_base, escala_id, dados_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          nome = excluded.nome,
          cargo = excluded.cargo,
          departamento = excluded.departamento,
          salario_base = excluded.salario_base,
          escala_id = excluded.escala_id,
          dados_json = excluded.dados_json,
          updated_at = excluded.updated_at
      `)
      .run(
        String(colab.id),
        String(colab.nome || "Colaborador"),
        String(colab.cargo || "Geral"),
        String(colab.departamento || "Geral"),
        Number(colab.salarioBase) || 0,
        colab.escalaId ? String(colab.escalaId) : null,
        JSON.stringify(colab),
        now
      );
    if (enfileirarSync) {
      this.enfileirarSync("colaboradores", String(colab.id), "upsert", colab);
    }
  }

  public deletarColaborador(id: string, enfileirarSync = true) {
    this.db.prepare("DELETE FROM colaboradores WHERE id = ?").run(id);
    if (enfileirarSync) {
      this.enfileirarSync("colaboradores", id, "delete", null);
    }
  }

  public salvarEscala(escala: any, enfileirarSync = true) {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO escalas (id, nome, tipo, carga_semanal_horas, dados_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          nome = excluded.nome,
          tipo = excluded.tipo,
          carga_semanal_horas = excluded.carga_semanal_horas,
          dados_json = excluded.dados_json,
          updated_at = excluded.updated_at
      `)
      .run(
        String(escala.id),
        String(escala.nome || "Escala"),
        String(escala.tipo || "5x2"),
        Number(escala.cargaSemanalHoras) || 40,
        JSON.stringify(escala),
        now
      );
    if (enfileirarSync) {
      this.enfileirarSync("escalas", String(escala.id), "upsert", escala);
    }
  }

  public deletarEscala(id: string, enfileirarSync = true) {
    this.db.prepare("DELETE FROM escalas WHERE id = ?").run(id);
    if (enfileirarSync) {
      this.enfileirarSync("escalas", id, "delete", null);
    }
  }

  public salvarComprovante(comp: any, enfileirarSync = true, syncStatus = enfileirarSync ? "pending" : "synced") {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO comprovantes_ponto (
          id, colaborador_id, data, hora, tipo_batida, nsr, timestamp_iso, origem, dados_json, sync_status, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          colaborador_id = excluded.colaborador_id,
          data = excluded.data,
          hora = excluded.hora,
          tipo_batida = excluded.tipo_batida,
          nsr = excluded.nsr,
          timestamp_iso = excluded.timestamp_iso,
          origem = excluded.origem,
          dados_json = excluded.dados_json,
          sync_status = excluded.sync_status,
          updated_at = excluded.updated_at
      `)
      .run(
        String(comp.id),
        String(comp.colaboradorId || ""),
        String(comp.data || ""),
        String(comp.hora || ""),
        String(comp.tipoBatida || "Entrada 1"),
        comp.nsr !== undefined && comp.nsr !== null ? Number(comp.nsr) : null,
        comp.timestampIso ? String(comp.timestampIso) : comp.timestamp ? String(comp.timestamp) : now,
        comp.origem ? String(comp.origem) : null,
        JSON.stringify(comp),
        syncStatus,
        now
      );
    if (enfileirarSync) {
      this.enfileirarSync("comprovantes_ponto", String(comp.id), "upsert", comp);
    }
  }

  public deletarComprovante(id: string, enfileirarSync = true) {
    this.db.prepare("DELETE FROM comprovantes_ponto WHERE id = ?").run(id);
    if (enfileirarSync) {
      this.enfileirarSync("comprovantes_ponto", id, "delete", null);
    }
  }

  public salvarSolicitacao(solic: any, enfileirarSync = true, syncStatus = enfileirarSync ? "pending" : "synced") {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO solicitacoes_ajustes (id, colaborador_id, tipo, data_ocorrencia, status, dados_json, sync_status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          colaborador_id = excluded.colaborador_id,
          tipo = excluded.tipo,
          data_ocorrencia = excluded.data_ocorrencia,
          status = excluded.status,
          dados_json = excluded.dados_json,
          sync_status = excluded.sync_status,
          updated_at = excluded.updated_at
      `)
      .run(
        String(solic.id),
        String(solic.colaboradorId || ""),
        String(solic.tipo || ""),
        String(solic.dataOcorrencia || ""),
        String(solic.status || "Pendente"),
        JSON.stringify(solic),
        syncStatus,
        now
      );
    if (enfileirarSync) {
      // Evita enviar anexos base64 gigantes repetidamente ao Firestore quando exceder limite seguro
      const payloadCompacto = { ...solic };
      if (typeof payloadCompacto.comprovanteFotoBase64 === "string" && payloadCompacto.comprovanteFotoBase64.length > 150000) {
        delete payloadCompacto.comprovanteFotoBase64;
      }
      this.enfileirarSync("solicitacoes_ajustes", String(solic.id), "upsert", payloadCompacto);
    }
  }

  public deletarSolicitacao(id: string, enfileirarSync = true) {
    this.db.prepare("DELETE FROM solicitacoes_ajustes WHERE id = ?").run(id);
    if (enfileirarSync) {
      this.enfileirarSync("solicitacoes_ajustes", id, "delete", null);
    }
  }

  public salvarRegistroPonto(reg: any, enfileirarSync = true) {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO registros_ponto (id, colaborador_id, timestamp, tipo, status, dados_json, sync_status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          colaborador_id = excluded.colaborador_id,
          timestamp = excluded.timestamp,
          tipo = excluded.tipo,
          status = excluded.status,
          dados_json = excluded.dados_json,
          sync_status = excluded.sync_status,
          updated_at = excluded.updated_at
      `)
      .run(
        String(reg.id),
        String(reg.colaboradorId || ""),
        String(reg.timestamp || now),
        String(reg.tipo || "ENTRADA"),
        String(reg.status || "AProvado"),
        JSON.stringify(reg),
        enfileirarSync ? "pending" : "synced",
        now
      );
    if (enfileirarSync) {
      const payloadCompacto = { ...reg };
      if (typeof payloadCompacto.selfieUrl === "string" && payloadCompacto.selfieUrl.length > 150000) {
        delete payloadCompacto.selfieUrl;
      }
      this.enfileirarSync("registros_ponto", String(reg.id), "upsert", payloadCompacto);
    }
  }

  public salvarFechamento(fech: any, enfileirarSync = true, syncStatus = enfileirarSync ? "pending" : "synced") {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO fechamentos (id, colaborador_id, mes_ano, data_criacao, dados_json, sync_status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          colaborador_id = excluded.colaborador_id,
          mes_ano = excluded.mes_ano,
          data_criacao = excluded.data_criacao,
          dados_json = excluded.dados_json,
          sync_status = excluded.sync_status,
          updated_at = excluded.updated_at
      `)
      .run(
        String(fech.id),
        fech.fechamento?.colaboradorId ? String(fech.fechamento.colaboradorId) : null,
        fech.fechamento?.mesAno ? String(fech.fechamento.mesAno) : null,
        fech.dataCriacao ? String(fech.dataCriacao) : now,
        JSON.stringify(fech),
        syncStatus,
        now
      );
    if (enfileirarSync) {
      const payloadCompacto = { ...fech };
      if (typeof payloadCompacto.imagemUrl === "string" && payloadCompacto.imagemUrl.length > 150000) {
        delete payloadCompacto.imagemUrl;
      }
      this.enfileirarSync("fechamentos", String(fech.id), "upsert", payloadCompacto);
    }
  }

  public deletarFechamento(id: string, enfileirarSync = true) {
    this.db.prepare("DELETE FROM fechamentos WHERE id = ?").run(id);
    if (enfileirarSync) {
      this.enfileirarSync("fechamentos", id, "delete", null);
    }
  }

  public salvarConfiguracao(chave: string, dados: any, enfileirarSync = true) {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO configuracoes (chave, dados_json, sync_status, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(chave) DO UPDATE SET
          dados_json = excluded.dados_json,
          sync_status = excluded.sync_status,
          updated_at = excluded.updated_at
      `)
      .run(chave, JSON.stringify(dados), enfileirarSync ? "pending" : "synced", now);
    if (enfileirarSync) {
      this.enfileirarSync("configuracoes", chave, "upsert", dados);
    }
  }

  public limparRegistrosPonto(enfileirarSync = true): { compIds: string[]; regIds: string[] } {
    const compIds = (
      this.db.prepare("SELECT id FROM comprovantes_ponto").all() as Array<{ id: string }>
    ).map((r) => r.id);
    const regIds = (
      this.db.prepare("SELECT id FROM registros_ponto").all() as Array<{ id: string }>
    ).map((r) => r.id);
    this.execTransacao(() => {
      this.db.exec("DELETE FROM comprovantes_ponto;");
      this.db.exec("DELETE FROM registros_ponto;");
      this.db.exec("DELETE FROM fechamentos;");
      if (enfileirarSync) {
        for (const id of compIds) {
          this.enfileirarSync("comprovantes_ponto", id, "delete", null);
        }
        for (const id of regIds) {
          this.enfileirarSync("registros_ponto", id, "delete", null);
        }
      }
    });
    return { compIds, regIds };
  }

  public resetarTodosDados() {
    this.execTransacao(() => {
      this.db.exec("DELETE FROM colaboradores;");
      this.db.exec("DELETE FROM registros_ponto;");
      this.db.exec("DELETE FROM fechamentos;");
      this.db.exec("DELETE FROM solicitacoes_ajustes;");
      this.db.exec("DELETE FROM comprovantes_ponto;");
      this.db.exec("DELETE FROM sync_outbox;");
    });
  }

  // ==================== OUTBOX DE SINCRONIZAÇÃO HÍBRIDA ====================
  public enfileirarSync(colecao: string, docId: string, operacao: OutboxOperacao, payload: any) {
    const id = `${colecao}:${docId}`;
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO sync_outbox (id, colecao, doc_id, operacao, payload_json, tentativas, ultimo_erro, updated_at)
        VALUES (?, ?, ?, ?, ?, 0, NULL, ?)
        ON CONFLICT(id) DO UPDATE SET
          operacao = excluded.operacao,
          payload_json = excluded.payload_json,
          updated_at = excluded.updated_at
      `)
      .run(id, colecao, docId, operacao, payload ? JSON.stringify(payload) : null, now);
  }

  public temPendenciaOutbox(colecao: string, docId: string): boolean {
    const row = this.db
      .prepare("SELECT id FROM sync_outbox WHERE id = ?")
      .get(`${colecao}:${docId}`);
    return Boolean(row);
  }

  public listarOutbox(limite = 25): SyncOutboxItem[] {
    const rows = this.db
      .prepare("SELECT id, colecao, doc_id, operacao, payload_json, tentativas, ultimo_erro, updated_at FROM sync_outbox ORDER BY updated_at ASC LIMIT ?")
      .all(limite) as Array<{
      id: string;
      colecao: string;
      doc_id: string;
      operacao: OutboxOperacao;
      payload_json: string | null;
      tentativas: number;
      ultimo_erro: string | null;
      updated_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      colecao: r.colecao,
      docId: r.doc_id,
      operacao: r.operacao,
      payloadJson: r.payload_json,
      tentativas: Number(r.tentativas || 0),
      ultimoErro: r.ultimo_erro,
      updatedAt: r.updated_at,
    }));
  }

  public confirmarSyncOutbox(id: string, colecao: string, docId: string) {
    this.db.prepare("DELETE FROM sync_outbox WHERE id = ?").run(id);
    const tabelaMapa: Record<string, string> = {
      comprovantes_ponto: "comprovantes_ponto",
      solicitacoes_ajustes: "solicitacoes_ajustes",
      registros_ponto: "registros_ponto",
      fechamentos: "fechamentos",
      configuracoes: "configuracoes",
    };
    const tabela = tabelaMapa[colecao];
    if (tabela) {
      const colChave = tabela === "configuracoes" ? "chave" : "id";
      this.db.prepare(`UPDATE ${tabela} SET sync_status = 'synced' WHERE ${colChave} = ?`).run(docId);
    }
  }

  public registrarFalhaOutbox(id: string, erro: string) {
    this.db
      .prepare("UPDATE sync_outbox SET tentativas = tentativas + 1, ultimo_erro = ? WHERE id = ?")
      .run(erro.slice(0, 500), id);
  }

  public close() {
    try {
      this.db.close();
    } catch {
      // ignore
    }
  }
}
