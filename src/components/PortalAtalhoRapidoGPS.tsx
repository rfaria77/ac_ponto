import React, { useEffect, useState, useCallback } from "react";
import {
  Clock,
  MapPin,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Navigation,
  Check,
  ShieldAlert,
} from "lucide-react";
import { BatidaDia } from "../lib/calculosPonto";
import { ComprovantePonto } from "../utils/comprovantePonto";
import {
  LeituraGeolocalizacao,
  PermissaoGpsStatus,
  SedeEmpresaConfig,
  SEDE_EMPRESA_PADRAO,
  capturarGeolocalizacaoTempoReal,
  consultarPermissaoGps,
  formatarDistanciaLegivel,
} from "../utils/geolocalizacao";

export type CampoPortalBatida = "entrada1" | "saida1" | "entrada2" | "saida2";

interface EtapaBatidaConfig {
  campo: CampoPortalBatida;
  etapaCurta: string;
  titulo: string;
  tipoComprovante: ComprovantePonto["tipoBatida"];
  acaoRotulo: string;
}

const ETAPAS_BATIDA: EtapaBatidaConfig[] = [
  {
    campo: "entrada1",
    etapaCurta: "1ª Batida",
    titulo: "Entrada 1",
    tipoComprovante: "Entrada 1",
    acaoRotulo: "Bater Entrada",
  },
  {
    campo: "saida1",
    etapaCurta: "2ª Batida",
    titulo: "Saída Almoço",
    tipoComprovante: "Saída Almoço",
    acaoRotulo: "Bater Almoço",
  },
  {
    campo: "entrada2",
    etapaCurta: "3ª Batida",
    titulo: "Retorno Almoço",
    tipoComprovante: "Retorno Almoço",
    acaoRotulo: "Bater Retorno",
  },
  {
    campo: "saida2",
    etapaCurta: "4ª Batida",
    titulo: "Saída Expediente",
    tipoComprovante: "Saída Expediente",
    acaoRotulo: "Bater Saída",
  },
];

interface PortalAtalhoRapidoGPSProps {
  colaboradorId: string;
  colaboradorNome: string;
  dataReferenciaStr: string; // DD/MM/AAAA
  batidaDoDia?: BatidaDia;
  comprovantesDoDia: ComprovantePonto[];
  sedeConfig?: SedeEmpresaConfig;
  onRegistrarBatidaComGps: (
    campo: CampoPortalBatida,
    leituraGps: LeituraGeolocalizacao
  ) => Promise<void> | void;
}

export const RelogioPortalAtual: React.FC = () => {
  const [agora, setAgora] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setAgora(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="flex flex-col items-center justify-center text-center">
      <div className="text-3xl sm:text-4xl font-mono tabular-nums font-extrabold text-white tracking-tight">
        {agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
      </div>
      <div className="text-xs text-slate-400 mt-1 capitalize">
        {agora.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}
      </div>
    </div>
  );
};

export const PortalAtalhoRapidoGPS: React.FC<PortalAtalhoRapidoGPSProps> = ({
  colaboradorId,
  dataReferenciaStr,
  batidaDoDia,
  comprovantesDoDia,
  sedeConfig,
  onRegistrarBatidaComGps,
}) => {
  const sedeAtiva = sedeConfig || SEDE_EMPRESA_PADRAO;
  const [permissaoGps, setPermissaoGps] = useState<PermissaoGpsStatus>("unknown");
  const [leituraGps, setLeituraGps] = useState<LeituraGeolocalizacao | null>(null);
  const [verificandoSinal, setVerificandoSinal] = useState<boolean>(false);
  const [campoCapturando, setCampoCapturando] = useState<CampoPortalBatida | null>(null);

  const verificarSinalGps = useCallback(async () => {
    setVerificandoSinal(true);
    try {
      const permAntes = await consultarPermissaoGps();
      setPermissaoGps(permAntes);
      const leitura = await capturarGeolocalizacaoTempoReal(9000, sedeAtiva);
      setLeituraGps(leitura);
      if (leitura.status === "sucesso") {
        setPermissaoGps("granted");
      } else if (leitura.codigoErro === "PERMISSION_DENIED") {
        setPermissaoGps("denied");
      } else if (leitura.codigoErro === "UNSUPPORTED") {
        setPermissaoGps("unsupported");
      }
      return leitura;
    } finally {
      setVerificandoSinal(false);
    }
  }, [sedeAtiva]);

  useEffect(() => {
    let ativo = true;
    let permObj: PermissionStatus | null = null;
    let handleChange: (() => void) | null = null;

    const inicializarGps = async () => {
      const status = await consultarPermissaoGps();
      if (!ativo) return;
      setPermissaoGps(status);

      // Se o navegador já concedeu permissão (ou não informa previamente), captura sinal imediatamente.
      // Se estiver em "prompt", tenta disparar solicitação ao abrir o portal ou mantém aviso claro se bloqueado.
      if (status !== "denied" && status !== "unsupported") {
        setVerificandoSinal(true);
        const leitura = await capturarGeolocalizacaoTempoReal(9000, sedeAtiva);
        if (!ativo) return;
        setLeituraGps(leitura);
        if (leitura.status === "sucesso") {
          setPermissaoGps("granted");
        } else if (leitura.codigoErro === "PERMISSION_DENIED") {
          setPermissaoGps("denied");
        }
        setVerificandoSinal(false);
      }

      try {
        if (typeof navigator !== "undefined" && navigator.permissions?.query) {
          permObj = await navigator.permissions.query({ name: "geolocation" as PermissionName });
          handleChange = () => {
            if (!ativo || !permObj) return;
            const novoEstado = permObj.state as PermissaoGpsStatus;
            setPermissaoGps(novoEstado);
            if (novoEstado === "granted") {
              verificarSinalGps();
            }
          };
          permObj.addEventListener?.("change", handleChange);
        }
      } catch {
        // Ignora se Permissions API não estiver disponível
      }
    };

    inicializarGps();

    return () => {
      ativo = false;
      if (permObj && handleChange) {
        permObj.removeEventListener?.("change", handleChange);
      }
    };
  }, [colaboradorId, sedeAtiva.lat, sedeAtiva.lon, sedeAtiva.raioPermitidoMetros]);

  // Identifica automaticamente qual é a próxima batida pendente
  const proximaEtapa: EtapaBatidaConfig | null =
    ETAPAS_BATIDA.find((etapa) => !batidaDoDia?.[etapa.campo]) || null;

  const totalBatidasHoje = ETAPAS_BATIDA.filter((etapa) =>
    Boolean(batidaDoDia?.[etapa.campo])
  ).length;

  const executarBatida = async (campo: CampoPortalBatida) => {
    if (campoCapturando) return;
    setCampoCapturando(campo);
    try {
      // Solicita/captura GPS em tempo real no momento exato do clique
      const gpsNoMomentoDoClique = await capturarGeolocalizacaoTempoReal(10000, sedeAtiva);
      setLeituraGps(gpsNoMomentoDoClique);

      if (gpsNoMomentoDoClique.status === "sucesso") {
        setPermissaoGps("granted");
      } else if (gpsNoMomentoDoClique.codigoErro === "PERMISSION_DENIED") {
        setPermissaoGps("denied");
      } else if (gpsNoMomentoDoClique.codigoErro === "UNSUPPORTED") {
        setPermissaoGps("unsupported");
      }

      await onRegistrarBatidaComGps(campo, gpsNoMomentoDoClique);
    } finally {
      setCampoCapturando(null);
    }
  };

  const buscandoGps = verificandoSinal || campoCapturando !== null;
  const gpsAutorizadoEAtivo =
    leituraGps?.status === "sucesso" && leituraGps.lat !== undefined && leituraGps.lon !== undefined;
  const precisaAutorizarGps =
    permissaoGps === "prompt" ||
    permissaoGps === "denied" ||
    permissaoGps === "unsupported" ||
    leituraGps?.status === "erro";

  const obterComprovanteDaEtapa = (tipoBatida: ComprovantePonto["tipoBatida"]) => {
    const daEtapa = comprovantesDoDia.filter((c) => c.tipoBatida === tipoBatida);
    if (daEtapa.length === 0) return undefined;
    return daEtapa.sort((a, b) =>
      String(b.timestampIso || "").localeCompare(String(a.timestampIso || ""))
    )[0];
  };

  return (
    <div className="space-y-5">
      {/* Aviso de Autorização Obrigatória de GPS (exibido apenas quando pendente, negado ou sem sinal) */}
      {precisaAutorizarGps && !buscandoGps && (
        <div
          className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
            permissaoGps === "denied" || leituraGps?.codigoErro === "PERMISSION_DENIED"
              ? "bg-rose-950/40 border-rose-500/40 text-rose-200"
              : "bg-amber-950/40 border-amber-500/40 text-amber-200"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                permissaoGps === "denied" || leituraGps?.codigoErro === "PERMISSION_DENIED"
                  ? "text-rose-400"
                  : "text-amber-400"
              }`}
            />
            <div className="space-y-0.5">
              <div className="font-bold text-white">
                {permissaoGps === "denied" || leituraGps?.codigoErro === "PERMISSION_DENIED"
                  ? "Autorização de GPS bloqueada no navegador"
                  : "Autorize o GPS para registrar o ponto"}
              </div>
              <p className="text-[11px] opacity-90 leading-relaxed">
                {permissaoGps === "denied" || leituraGps?.codigoErro === "PERMISSION_DENIED"
                  ? "Para bater o ponto e registrar a distância até a sede, toque no cadeado da barra de endereço do navegador, libere 'Localização' e tente novamente."
                  : leituraGps?.erroMensagem ||
                    "É obrigatório autorizar a localização GPS para validar cada batida e informar a distância da sede."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => verificarSinalGps()}
            disabled={buscandoGps}
            className={`px-3.5 py-2 rounded-xl font-bold text-xs shrink-0 flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              permissaoGps === "denied" || leituraGps?.codigoErro === "PERMISSION_DENIED"
                ? "bg-rose-600 hover:bg-rose-500 text-white"
                : "bg-amber-500 hover:bg-amber-400 text-slate-950"
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>
              {permissaoGps === "denied" || leituraGps?.codigoErro === "PERMISSION_DENIED"
                ? "Tentar Novamente"
                : "Autorizar GPS"}
            </span>
          </button>
        </div>
      )}

      {/* 1. Terminal Central: Relógio + Ação Principal com GPS Integrado */}
      <div className="bg-slate-950/70 border border-slate-800 rounded-3xl p-6 sm:p-8 flex flex-col items-center justify-center text-center space-y-5 shadow-inner relative overflow-hidden">
        {/* Glow sutil */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 bg-sky-500/5 rounded-full blur-3xl pointer-events-none" />

        {/* Relógio Digital */}
        <RelogioPortalAtual />

        {/* Botão de Ação Principal (Hero Action) */}
        <div className="w-full max-w-sm space-y-2.5">
          {proximaEtapa ? (
            <button
              type="button"
              disabled={campoCapturando !== null}
              onClick={() => executarBatida(proximaEtapa.campo)}
              className="w-full py-4 px-6 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-base shadow-lg shadow-sky-600/25 flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-60 active:scale-[0.99]"
            >
              {campoCapturando === proximaEtapa.campo ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Solicitando GPS e Registrando...</span>
                </>
              ) : (
                <>
                  <Navigation className="w-5 h-5" />
                  <span>
                    {gpsAutorizadoEAtivo
                      ? `Registrar ${proximaEtapa.titulo}`
                      : `Autorizar GPS e Registrar ${proximaEtapa.titulo}`}
                  </span>
                </>
              )}
            </button>
          ) : (
            <div className="py-3 px-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold flex items-center justify-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Jornada Completa: 4 de 4 batidas registradas hoje!</span>
            </div>
          )}

          {/* Status do GPS + Distância atual até a Sede */}
          <div className="flex items-center justify-center gap-2 text-xs text-slate-400">
            {buscandoGps ? (
              <span className="flex items-center gap-1.5 text-sky-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Obtendo autorização e sinal GPS...</span>
              </span>
            ) : leituraGps?.status === "erro" || leituraGps?.nivelPrecisao === "indisponivel" ? (
              <span className="flex items-center gap-1.5 text-amber-400">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>GPS obrigatório não autorizado</span>
              </span>
            ) : leituraGps ? (
              <span className="flex flex-wrap items-center justify-center gap-1.5 text-slate-300">
                <MapPin
                  className={`w-3.5 h-3.5 shrink-0 ${
                    leituraGps.dentroDaSede ? "text-emerald-400" : "text-amber-400"
                  }`}
                />
                <span className="font-semibold text-white">
                  {formatarDistanciaLegivel(leituraGps.distanciaMetros)}
                </span>
                <span className="text-slate-500">·</span>
                <span className={leituraGps.dentroDaSede ? "text-emerald-400" : "text-amber-400"}>
                  {leituraGps.dentroDaSede ? "Na sede" : "Local externo"}
                </span>
                {leituraGps.precisaoMetros !== undefined && (
                  <>
                    <span className="text-slate-500">·</span>
                    <span>±{leituraGps.precisaoMetros}m</span>
                  </>
                )}
              </span>
            ) : null}

            <button
              type="button"
              disabled={buscandoGps}
              onClick={() => verificarSinalGps()}
              className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors disabled:opacity-40 cursor-pointer"
              title="Atualizar sinal GPS e distância da sede"
            >
              <RefreshCw className={`w-3 h-3 ${verificandoSinal ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </div>

      {/* 2. Timeline das 4 Batidas do Dia com Distância Individual da Sede */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-400 px-1">
          <span className="font-semibold text-slate-300">
            Jornada de {dataReferenciaStr}
          </span>
          <span className="font-mono tabular-nums text-[11px]">
            {totalBatidasHoje} de 4 registradas
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {ETAPAS_BATIDA.map((etapa, idx) => {
            const horaRegistrada = batidaDoDia?.[etapa.campo] || "";
            const jaRegistrada = Boolean(horaRegistrada);
            const ehProxima = proximaEtapa?.campo === etapa.campo;
            const estaCapturandoEsta = campoCapturando === etapa.campo;
            const compEtapa = obterComprovanteDaEtapa(etapa.tipoComprovante);
            const precisaoEtapa = compEtapa?.geolocalizacao?.precisaoMetros;
            const distanciaEtapa = compEtapa?.geolocalizacao?.distanciaMetros;
            const dentroSedeEtapa = compEtapa?.geolocalizacao?.dentroDaSede;

            return (
              <div
                key={etapa.campo}
                onClick={() => {
                  if (campoCapturando === null) {
                    executarBatida(etapa.campo);
                  }
                }}
                className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-3 text-left ${
                  ehProxima
                    ? "bg-sky-950/40 border-sky-500/50 hover:border-sky-400 shadow-sm"
                    : jaRegistrada
                    ? "bg-slate-950/60 border-slate-800 hover:border-slate-700"
                    : "bg-slate-950/30 border-slate-800/60 opacity-60 hover:opacity-100 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400 font-medium">
                    {idx + 1}ª · {etapa.titulo}
                  </span>
                  <div
                    className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs shrink-0 ${
                      estaCapturandoEsta
                        ? "bg-sky-500 text-white"
                        : jaRegistrada
                        ? "bg-emerald-500/20 text-emerald-400"
                        : ehProxima
                        ? "bg-sky-500/20 text-sky-300"
                        : "bg-slate-900 text-slate-500"
                    }`}
                  >
                    {estaCapturandoEsta ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : jaRegistrada ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Clock className="w-3 h-3" />
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-lg font-mono tabular-nums font-bold text-white">
                    {jaRegistrada ? horaRegistrada : "--:--"}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1 space-y-0.5">
                    {jaRegistrada ? (
                      <>
                        {distanciaEtapa !== undefined ? (
                          <div
                            className={`flex items-center gap-1 font-medium truncate ${
                              dentroSedeEtapa === false ? "text-amber-400" : "text-emerald-400"
                            }`}
                            title={`${formatarDistanciaLegivel(distanciaEtapa)}${
                              precisaoEtapa !== undefined ? ` · Precisão ±${precisaoEtapa}m` : ""
                            }`}
                          >
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              {formatarDistanciaLegivel(distanciaEtapa)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-emerald-400 block truncate">
                            Gravado {precisaoEtapa !== undefined ? `(±${precisaoEtapa}m)` : ""}
                          </span>
                        )}
                        {distanciaEtapa !== undefined && precisaoEtapa !== undefined && (
                          <div className="text-[9px] text-slate-500 truncate">
                            {dentroSedeEtapa === false ? "Local externo" : "Na sede"} · ±{precisaoEtapa}m
                          </div>
                        )}
                      </>
                    ) : ehProxima ? (
                      <span className="text-sky-300 font-medium">Clique para bater (GPS)</span>
                    ) : (
                      <span>Aguardando</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
