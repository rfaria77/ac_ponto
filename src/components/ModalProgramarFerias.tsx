import React, { useState, useEffect, useMemo } from "react";
import { Calendar, Palmtree, Plus, Trash2, X, Users, Info } from "lucide-react";
import { normalizarDataParaDDMMYYYY, parseDataParaUtcMs } from "../lib/calculosPonto";

export interface ColaboradorFeriasOption {
  id: string;
  nome: string;
  cargo: string;
}

export interface PeriodoFeriasItem {
  id: string;
  colaboradorId: string;
  colaboradorNome: string;
  tipo: string;
  dataOcorrencia: string; // DD/MM/AAAA
  dataFim?: string; // DD/MM/AAAA
  diasAfastamento?: number;
  descricaoJustificativa?: string;
  descricao?: string;
  status: string;
}

interface ModalProgramarFeriasProps {
  aberta: boolean;
  colaboradores: ColaboradorFeriasOption[];
  colaboradorInicialId?: string;
  solicitacoes: PeriodoFeriasItem[];
  onFechar: () => void;
  onSalvarFerias: (dados: {
    colaboradorId: string;
    dataInicioBR: string;
    dataFimBR: string;
    diasTotal: number;
    observacao: string;
  }) => Promise<void> | void;
  onExcluirFerias: (id: string) => Promise<void> | void;
}

function isoParaBr(iso: string): string {
  if (!iso || !iso.includes("-")) return iso;
  const [a, m, d] = iso.split("-");
  return `${d.padStart(2, "0")}/${m.padStart(2, "0")}/${a}`;
}

function formatarIsoHoje(offsetDias = 0): string {
  const agora = new Date();
  const utc = Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate() + offsetDias);
  const d = new Date(utc);
  const ano = d.getUTCFullYear();
  const mes = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dia = String(d.getUTCDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function somarDiasEmIso(iso: string, dias: number): string {
  const ms = parseDataParaUtcMs(iso);
  if (ms === null) return iso;
  const d = new Date(ms + dias * 86400000);
  const ano = d.getUTCFullYear();
  const mes = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dia = String(d.getUTCDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

export const ModalProgramarFerias: React.FC<ModalProgramarFeriasProps> = ({
  aberta,
  colaboradores,
  colaboradorInicialId,
  solicitacoes,
  onFechar,
  onSalvarFerias,
  onExcluirFerias,
}) => {
  const [colabId, setColabId] = useState<string>(
    colaboradorInicialId || colaboradores[0]?.id || ""
  );
  const [dataInicioIso, setDataInicioIso] = useState<string>(() => formatarIsoHoje(0));
  const [dataFimIso, setDataFimIso] = useState<string>(() => formatarIsoHoje(14));
  const [observacao, setObservacao] = useState<string>("");
  const [salvando, setSalvando] = useState<boolean>(false);

  useEffect(() => {
    if (aberta) {
      setColabId(colaboradorInicialId || colaboradores[0]?.id || "");
    }
  }, [aberta, colaboradorInicialId, colaboradores]);

  const diasCalculados = useMemo(() => {
    const ini = parseDataParaUtcMs(dataInicioIso);
    const fim = parseDataParaUtcMs(dataFimIso);
    if (ini === null || fim === null || fim < ini) return 1;
    return Math.round((fim - ini) / 86400000) + 1;
  }, [dataInicioIso, dataFimIso]);

  const periodosDoColaborador = useMemo(() => {
    return solicitacoes
      .filter((s) => {
        if (!s || s.colaboradorId !== colabId) return false;
        const tipoLower = String(s.tipo || "").toLowerCase();
        return (
          (tipoLower.includes("férias") || tipoLower.includes("ferias")) &&
          (s.status === "Aprovado" || s.status === "Abonado")
        );
      })
      .sort((a, b) => {
        const msA = parseDataParaUtcMs(a.dataOcorrencia) || 0;
        const msB = parseDataParaUtcMs(b.dataOcorrencia) || 0;
        return msB - msA;
      });
  }, [solicitacoes, colabId]);

  if (!aberta) return null;

  const handleAlterarInicio = (novaInicio: string) => {
    setDataInicioIso(novaInicio);
    const iniMs = parseDataParaUtcMs(novaInicio);
    const fimMs = parseDataParaUtcMs(dataFimIso);
    if (iniMs !== null && (fimMs === null || fimMs < iniMs)) {
      setDataFimIso(somarDiasEmIso(novaInicio, Math.max(0, diasCalculados - 1)));
    }
  };

  const handleAlterarQtdDias = (qtdStr: string) => {
    const qtd = Math.max(1, Math.min(60, parseInt(qtdStr, 10) || 1));
    setDataFimIso(somarDiasEmIso(dataInicioIso, qtd - 1));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colabId || !dataInicioIso || !dataFimIso) return;
    setSalvando(true);
    try {
      await onSalvarFerias({
        colaboradorId: colabId,
        dataInicioBR: isoParaBr(dataInicioIso),
        dataFimBR: isoParaBr(dataFimIso),
        diasTotal: diasCalculados,
        observacao: observacao.trim(),
      });
      setObservacao("");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-xl w-full shadow-2xl space-y-5 text-white my-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center border border-sky-500/30">
              <Palmtree className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Programar Período de Férias</h3>
              <p className="text-xs text-slate-400">
                Dias programados não são computados na folha de ponto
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

        <div className="p-3.5 rounded-2xl bg-sky-950/40 border border-sky-500/30 text-xs text-sky-200 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <span className="leading-relaxed">
            Durante o período programado, os dias ficam marcados como <strong>Férias</strong> e{" "}
            <strong>não geram</strong> carga horária prevista, faltas, atrasos, créditos ou débitos no banco de horas.
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-sky-400" />
              Colaborador
            </label>
            <select
              value={colabId}
              onChange={(e) => setColabId(e.target.value)}
              required
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-semibold focus:outline-none focus:border-sky-500"
            >
              {colaboradores.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome} — {c.cargo}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Início das Férias
              </label>
              <input
                type="date"
                value={dataInicioIso}
                onChange={(e) => handleAlterarInicio(e.target.value)}
                required
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Término das Férias
              </label>
              <input
                type="date"
                value={dataFimIso}
                min={dataInicioIso}
                onChange={(e) => setDataFimIso(e.target.value)}
                required
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Total de Dias
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={diasCalculados}
                onChange={(e) => handleAlterarQtdDias(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono text-center focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Descrição / Período Aquisitivo (Opcional)
            </label>
            <input
              type="text"
              placeholder="Ex: Férias anuais 2026/2027, 1º período 15 dias, férias coletivas..."
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={salvando || !colabId}
              className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold shadow-lg shadow-sky-600/25 flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>
                {salvando
                  ? "Salvando..."
                  : `Programar ${diasCalculados} ${diasCalculados === 1 ? "dia" : "dias"} de Férias`}
              </span>
            </button>
          </div>
        </form>

        {/* Lista de períodos já programados para este colaborador */}
        <div className="pt-4 border-t border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-300 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-sky-400" />
              Férias Programadas do Colaborador
            </span>
            <span className="text-[11px] text-slate-400 font-mono">
              {periodosDoColaborador.length}{" "}
              {periodosDoColaborador.length === 1 ? "período" : "períodos"}
            </span>
          </div>

          {periodosDoColaborador.length === 0 ? (
            <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800/80 text-center text-xs text-slate-500">
              Nenhum período de férias programado para este colaborador.
            </div>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {periodosDoColaborador.map((p) => {
                const iniBR = normalizarDataParaDDMMYYYY(p.dataOcorrencia);
                const fimBR = p.dataFim
                  ? normalizarDataParaDDMMYYYY(p.dataFim)
                  : iniBR;
                const qtdDias =
                  p.diasAfastamento ||
                  (() => {
                    const iMs = parseDataParaUtcMs(iniBR);
                    const fMs = parseDataParaUtcMs(fimBR);
                    return iMs !== null && fMs !== null && fMs >= iMs
                      ? Math.round((fMs - iMs) / 86400000) + 1
                      : 1;
                  })();

                return (
                  <div
                    key={p.id}
                    className="p-3 rounded-2xl bg-slate-950 border border-sky-500/25 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-bold text-sky-300 flex items-center gap-2 flex-wrap">
                        <span className="font-mono">
                          {iniBR} até {fimBR}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-200 border border-sky-500/30 text-[10px]">
                          {qtdDias} {qtdDias === 1 ? "dia" : "dias"}
                        </span>
                      </div>
                      {(p.descricaoJustificativa || p.descricao) && (
                        <p className="text-[11px] text-slate-400 truncate">
                          {p.descricaoJustificativa || p.descricao}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onExcluirFerias(p.id)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer"
                      title="Cancelar / remover período de férias"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onFechar}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
