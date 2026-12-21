import React, { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarClock,
  Check,
  CheckSquare,
  Clock,
  History,
  Info,
  Search,
  Square,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  HorarioTrabalhoColab,
  VigenciaEscalaColab,
  normalizarDataParaDDMMYYYY,
  ordenarVigenciasEscala,
  parseDataParaUtcMs,
} from "../lib/calculosPonto";

export interface EscalaOpcaoModal {
  id: string;
  nome: string;
  tipo: string;
  diasSemana: string;
  cargaSemanalHoras: number;
  horario: HorarioTrabalhoColab;
}

export interface ColaboradorEscalaModal {
  id: string;
  nome: string;
  cargo: string;
  departamento?: string;
  escalaId?: string;
  horarioTrabalho: HorarioTrabalhoColab;
  historicoEscalas?: VigenciaEscalaColab[];
}

interface ModalAlterarEscalaComDataProps {
  aberta: boolean;
  colaboradores: ColaboradorEscalaModal[];
  escalas: EscalaOpcaoModal[];
  colaboradoresIniciaisIds?: string[];
  escalaInicialId?: string;
  onFechar: () => void;
  onSalvarMudancaEscala: (dados: {
    colaboradorIds: string[];
    dataInicioBR: string;
    escalaId?: string;
    nomeEscala: string;
    horario: HorarioTrabalhoColab;
    observacao?: string;
  }) => Promise<void> | void;
  onExcluirVigencia?: (colaboradorId: string, vigenciaId: string) => Promise<void> | void;
}

function isoParaBr(iso: string): string {
  if (!iso || !iso.includes("-")) return normalizarDataParaDDMMYYYY(iso);
  const [a, m, d] = iso.split("-");
  return `${d.padStart(2, "0")}/${m.padStart(2, "0")}/${a}`;
}

function formatarIsoHoje(): string {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, "0");
  const dia = String(agora.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function formatarIsoMesAtual(dia: number): string {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, "0");
  return `${ano}-${mes}-${String(dia).padStart(2, "0")}`;
}

function formatarIsoProximoMesDia1(): string {
  const agora = new Date();
  let ano = agora.getFullYear();
  let mes = agora.getMonth() + 2;
  if (mes > 12) {
    mes = 1;
    ano += 1;
  }
  return `${ano}-${String(mes).padStart(2, "0")}-01`;
}

export const ModalAlterarEscalaComData: React.FC<ModalAlterarEscalaComDataProps> = ({
  aberta,
  colaboradores,
  escalas,
  colaboradoresIniciaisIds,
  escalaInicialId,
  onFechar,
  onSalvarMudancaEscala,
  onExcluirVigencia,
}) => {
  const [selecionadosIds, setSelecionadosIds] = useState<string[]>([]);
  const [buscaColab, setBuscaColab] = useState<string>("");
  const [escalaSelecionadaId, setEscalaSelecionadaId] = useState<string>("");
  const [dataInicioIso, setDataInicioIso] = useState<string>(() => formatarIsoHoje());
  const [observacao, setObservacao] = useState<string>("");
  const [salvando, setSalvando] = useState<boolean>(false);

  // Campos customizados quando "Personalizado" é selecionado
  const [customEntrada, setCustomEntrada] = useState<string>("08:00");
  const [customAlmocoSaida, setCustomAlmocoSaida] = useState<string>("12:00");
  const [customAlmocoRetorno, setCustomAlmocoRetorno] = useState<string>("13:00");
  const [customSaida, setCustomSaida] = useState<string>("17:00");
  const [customSabadoAtivo, setCustomSabadoAtivo] = useState<boolean>(false);
  const [customSabadoEntrada, setCustomSabadoEntrada] = useState<string>("08:00");
  const [customSabadoSaida, setCustomSabadoSaida] = useState<string>("12:00");
  const [customSabadoComoDSR, setCustomSabadoComoDSR] = useState<boolean>(false);

  useEffect(() => {
    if (!aberta) return;
    const idsIniciais =
      colaboradoresIniciaisIds && colaboradoresIniciaisIds.length > 0
        ? colaboradoresIniciaisIds
        : colaboradores.length > 0
        ? [colaboradores[0].id]
        : [];
    setSelecionadosIds(idsIniciais);
    setBuscaColab("");
    setDataInicioIso(formatarIsoHoje());
    setObservacao("");

    const alvoEscalaId =
      escalaInicialId !== undefined
        ? escalaInicialId
        : escalas[0]?.id || "";
    setEscalaSelecionadaId(alvoEscalaId);

    const colabBase = colaboradores.find((c) => c.id === idsIniciais[0]);
    const escBase = escalas.find((e) => e.id === alvoEscalaId);
    const horBase = escBase?.horario || colabBase?.horarioTrabalho;
    if (horBase) {
      setCustomEntrada(horBase.entrada || "08:00");
      setCustomAlmocoSaida(horBase.almocoSaida || "12:00");
      setCustomAlmocoRetorno(horBase.almocoRetorno || "13:00");
      setCustomSaida(horBase.saida || "17:00");
      setCustomSabadoAtivo(Boolean(horBase.sabadoAtivo));
      setCustomSabadoEntrada(horBase.sabadoEntrada || "08:00");
      setCustomSabadoSaida(horBase.sabadoSaida || "12:00");
      setCustomSabadoComoDSR(Boolean(horBase.sabadoComoDSR));
    }
  }, [aberta, colaboradoresIniciaisIds, escalaInicialId, colaboradores, escalas]);

  const escalaEscolhidaObj = useMemo(() => {
    return escalas.find((e) => e.id === escalaSelecionadaId) || null;
  }, [escalas, escalaSelecionadaId]);

  const colaboradoresFiltrados = useMemo(() => {
    const q = buscaColab.trim().toLowerCase();
    if (!q) return colaboradores;
    return colaboradores.filter(
      (c) =>
        c.nome.toLowerCase().includes(q) ||
        c.cargo.toLowerCase().includes(q) ||
        (c.departamento && c.departamento.toLowerCase().includes(q))
    );
  }, [colaboradores, buscaColab]);

  const colabInspecionado = useMemo(() => {
    if (selecionadosIds.length === 1) {
      return colaboradores.find((c) => c.id === selecionadosIds[0]) || null;
    }
    return null;
  }, [colaboradores, selecionadosIds]);

  const historicoInspecionado = useMemo(() => {
    if (!colabInspecionado?.historicoEscalas) return [];
    return ordenarVigenciasEscala(colabInspecionado.historicoEscalas);
  }, [colabInspecionado]);

  if (!aberta) return null;

  const toggleColab = (id: string) => {
    setSelecionadosIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const dataInicioBR = isoParaBr(dataInicioIso);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selecionadosIds.length === 0 || !dataInicioIso) return;

    const horarioFinal: HorarioTrabalhoColab = escalaEscolhidaObj
      ? { ...escalaEscolhidaObj.horario }
      : {
          entrada: customEntrada,
          almocoSaida: customAlmocoSaida,
          almocoRetorno: customAlmocoRetorno,
          saida: customSaida,
          sabadoAtivo: customSabadoAtivo,
          sabadoEntrada: customSabadoAtivo ? customSabadoEntrada : undefined,
          sabadoSaida: customSabadoAtivo ? customSabadoSaida : undefined,
          sabadoComoDSR: customSabadoComoDSR,
        };

    const nomeFinal = escalaEscolhidaObj
      ? escalaEscolhidaObj.nome
      : `Personalizada (${horarioFinal.entrada}–${horarioFinal.saida})`;

    setSalvando(true);
    try {
      await onSalvarMudancaEscala({
        colaboradorIds: selecionadosIds,
        dataInicioBR,
        escalaId: escalaEscolhidaObj ? escalaEscolhidaObj.id : undefined,
        nomeEscala: nomeFinal,
        horario: horarioFinal,
        observacao: observacao.trim() || undefined,
      });
      onFechar();
    } finally {
      setSalvando(false);
    }
  };

  const hojeMs = (() => {
    const n = new Date();
    return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate());
  })();

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-2xl w-full shadow-2xl space-y-5 text-white my-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/30">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                Alterar Escala por Data de Vigência
              </h3>
              <p className="text-xs text-slate-400">
                Defina a nova escala e a data exata a partir da qual ela passa a valer
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 rounded-2xl bg-emerald-950/40 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span className="leading-relaxed">
            Os dias <strong>anteriores a {dataInicioBR || "--/--/----"}</strong> continuarão sendo apurados pela escala anterior de cada colaborador.{" "}
            <strong>A partir de {dataInicioBR || "--/--/----"}</strong>, o cálculo de jornada, atrasos e horas extras usará automaticamente a nova escala escolhida.
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 1. Data de Início da Vigência */}
          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                <Calendar className="w-4 h-4" />
                Considerar a partir de qual data?
              </label>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => setDataInicioIso(formatarIsoHoje())}
                  className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-semibold cursor-pointer"
                >
                  Hoje
                </button>
                <button
                  type="button"
                  onClick={() => setDataInicioIso(formatarIsoMesAtual(1))}
                  className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-semibold cursor-pointer"
                >
                  Dia 01 do mês
                </button>
                <button
                  type="button"
                  onClick={() => setDataInicioIso(formatarIsoMesAtual(16))}
                  className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-semibold cursor-pointer"
                >
                  Dia 16 (Meio do mês)
                </button>
                <button
                  type="button"
                  onClick={() => setDataInicioIso(formatarIsoProximoMesDia1())}
                  className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-semibold cursor-pointer"
                >
                  Dia 01 próximo mês
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <input
                  type="date"
                  value={dataInicioIso}
                  onChange={(e) => setDataInicioIso(e.target.value)}
                  required
                  className="w-full bg-slate-900 border border-emerald-500/40 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-emerald-400"
                />
              </div>
              <div>
                <input
                  type="text"
                  placeholder="Observação opcional (ex: Mudança de turno)"
                  value={observacao}
                  onChange={(e) => setObservacao(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* 2. Seleção da Nova Escala */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-sky-400" />
              Nova Escala de Trabalho
            </label>
            <select
              value={escalaSelecionadaId}
              onChange={(e) => setEscalaSelecionadaId(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-semibold focus:outline-none focus:border-emerald-500"
            >
              {escalas.map((esc) => (
                <option key={esc.id} value={esc.id}>
                  {esc.nome} ({esc.tipo} • {esc.diasSemana} • {esc.horario.entrada} às {esc.horario.saida})
                </option>
              ))}
              <option value="">-- Horário Personalizado (Definir abaixo) --</option>
            </select>

            {escalaEscolhidaObj ? (
              <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
                <span>
                  Entrada: <strong className="text-white">{escalaEscolhidaObj.horario.entrada}</strong> • Almoço:{" "}
                  <strong className="text-white">
                    {escalaEscolhidaObj.horario.almocoSaida}–{escalaEscolhidaObj.horario.almocoRetorno}
                  </strong>{" "}
                  • Saída: <strong className="text-white">{escalaEscolhidaObj.horario.saida}</strong>
                </span>
                <span className="text-amber-300 font-sans">
                  {escalaEscolhidaObj.horario.sabadoComoDSR
                    ? "Sáb: DSR (HE 100%)"
                    : escalaEscolhidaObj.horario.sabadoAtivo
                    ? `Sáb: ${escalaEscolhidaObj.horario.sabadoEntrada || "08:00"}–${escalaEscolhidaObj.horario.sabadoSaida || "12:00"}`
                    : "Sáb: Folga"}
                </span>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Entrada</label>
                    <input
                      type="time"
                      value={customEntrada}
                      onChange={(e) => setCustomEntrada(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2 py-1.5 text-white font-mono text-center"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Saída Almoço</label>
                    <input
                      type="time"
                      value={customAlmocoSaida}
                      onChange={(e) => setCustomAlmocoSaida(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2 py-1.5 text-white font-mono text-center"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Retorno Almoço</label>
                    <input
                      type="time"
                      value={customAlmocoRetorno}
                      onChange={(e) => setCustomAlmocoRetorno(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2 py-1.5 text-white font-mono text-center"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Saída</label>
                    <input
                      type="time"
                      value={customSaida}
                      onChange={(e) => setCustomSaida(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2 py-1.5 text-white font-mono text-center"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      checked={customSabadoAtivo}
                      onChange={(e) => setCustomSabadoAtivo(e.target.checked)}
                      className="rounded text-emerald-600 bg-slate-900 border-slate-700"
                    />
                    <span>Trabalha aos sábados</span>
                  </label>
                  {customSabadoAtivo && (
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <input
                        type="time"
                        value={customSabadoEntrada}
                        onChange={(e) => setCustomSabadoEntrada(e.target.value)}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
                      />
                      <span className="text-slate-500">às</span>
                      <input
                        type="time"
                        value={customSabadoSaida}
                        onChange={(e) => setCustomSabadoSaida(e.target.value)}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
                      />
                    </div>
                  )}
                  <label className="flex items-center gap-2 cursor-pointer text-[11px] text-cyan-300">
                    <input
                      type="checkbox"
                      checked={customSabadoComoDSR}
                      onChange={(e) => setCustomSabadoComoDSR(e.target.checked)}
                      className="rounded text-cyan-500 bg-slate-900 border-slate-700"
                    />
                    <span>Sábado como DSR (5x2 — Hora 100%)</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* 3. Seleção dos Colaboradores */}
          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-emerald-400" />
                Colaboradores ({selecionadosIds.length} selecionado{selecionadosIds.length === 1 ? "" : "s"})
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelecionadosIds(colaboradores.map((c) => c.id))}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <CheckSquare className="w-3 h-3 text-emerald-400" /> Todos
                </button>
                <button
                  type="button"
                  onClick={() => setSelecionadosIds([])}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Square className="w-3 h-3 text-slate-400" /> Nenhum
                </button>
              </div>
            </div>

            {colaboradores.length > 4 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filtrar colaborador por nome ou cargo..."
                  value={buscaColab}
                  onChange={(e) => setBuscaColab(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            )}

            <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
              {colaboradoresFiltrados.map((c) => {
                const marcado = selecionadosIds.includes(c.id);
                const escAtual = escalas.find((e) => e.id === c.escalaId);
                return (
                  <div
                    key={c.id}
                    onClick={() => toggleColab(c.id)}
                    className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      marcado
                        ? "bg-emerald-950/40 border-emerald-500/50"
                        : "bg-slate-950/70 border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                          marcado
                            ? "bg-emerald-500 border-emerald-400 text-slate-950"
                            : "border-slate-700 bg-slate-900"
                        }`}
                      >
                        {marcado && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-white text-xs truncate">{c.nome}</div>
                        <div className="text-[10px] text-slate-400 truncate">{c.cargo}</div>
                      </div>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-slate-300 shrink-0 font-mono">
                      {escAtual ? escAtual.nome : `${c.horarioTrabalho?.entrada || "08:00"}–${c.horarioTrabalho?.saida || "17:00"}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4. Histórico de Vigências do colaborador (quando único selecionado) */}
          {colabInspecionado && historicoInspecionado.length > 0 && (
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-300 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-sky-400" />
                  Histórico de Escalas de {colabInspecionado.nome}
                </span>
                <span className="text-[11px] text-slate-400 font-mono">
                  {historicoInspecionado.length} vigência{historicoInspecionado.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {historicoInspecionado.map((v, idx) => {
                  const vigMs = parseDataParaUtcMs(v.dataInicio) || 0;
                  const ehFutura = vigMs > hojeMs;
                  return (
                    <div
                      key={v.id}
                      className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-sky-300">
                            {idx === 0 && v.dataInicio === "01/01/2020"
                              ? "Escala Inicial"
                              : `A partir de ${normalizarDataParaDDMMYYYY(v.dataInicio)}`}
                          </span>
                          {ehFutura && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[9px] font-bold">
                              Programada
                            </span>
                          )}
                          <span className="font-bold text-white">{v.nomeEscala}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {v.horario.entrada}–{v.horario.saida} (Almoço {v.horario.almocoSaida}–{v.horario.almocoRetorno})
                          {v.observacao ? ` • ${v.observacao}` : ""}
                        </div>
                      </div>
                      {onExcluirVigencia && historicoInspecionado.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onExcluirVigencia(colabInspecionado.id, v.id)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                          title="Remover esta alteração de escala"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onFechar}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando || selecionadosIds.length === 0 || !dataInicioIso}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow-lg shadow-emerald-600/25 flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>
                {salvando
                  ? "Aplicando..."
                  : `Aplicar a partir de ${dataInicioBR || "--/--"} (${selecionadosIds.length})`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
