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
  Smartphone,
  ExternalLink,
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
  isDispositivoIOS,
  isDentroDeIframe,
  isPWAStandalone,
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
  onFeedbackGps?: (tipo: "sucesso" | "erro" | "aviso", titulo: string, msg: string) => void;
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
  onFeedbackGps,
  onRegistrarBatidaComGps,
}) => {
  const sedeAtiva = sedeConfig || SEDE_EMPRESA_PADRAO;
  const exigirLocalizacaoObrigatoria = Boolean(sedeAtiva.exigirLocalizacaoObrigatoria);
  const ehIOS = isDispositivoIOS();
  const dentroDeIframe = isDentroDeIframe();
  const emPWA = isPWAStandalone();

  const [permissaoGps, setPermissaoGps] = useState<PermissaoGpsStatus>("unknown");
  const [leituraGps, setLeituraGps] = useState<LeituraGeolocalizacao | null>(null);
  const [verificandoSinal, setVerificandoSinal] = useState<boolean>(false);
  const [campoCapturando, setCampoCapturando] = useState<CampoPortalBatida | null>(null);
  const [mostrarGuiaIOS, setMostrarGuiaIOS] = useState<boolean>(false);

  // Chamada síncrona direta no clique para forçar o prompt nativo do iPhone (Safari/PWA)
  const solicitarAutorizacaoLocalizacao = useCallback(
    async (mostrarFeedback = false) => {
      // Inicia a captura GPS SINCRONAMENTE antes de qualquer setState ou await
      const leituraPromise = capturarGeolocalizacaoTempoReal(12000, sedeAtiva);
      setVerificandoSinal(true);
      try {
        const leitura = await leituraPromise;
        setLeituraGps(leitura);

        if (leitura.status === "sucesso") {
          setPermissaoGps("granted");
          setMostrarGuiaIOS(false);
          if (mostrarFeedback && onFeedbackGps) {
            onFeedbackGps(
              "sucesso",
              "Localização Autorizada",
              `GPS ativo (${formatarDistanciaLegivel(leitura.distanciaMetros)}${
                leitura.precisaoMetros !== undefined ? ` · ±${leitura.precisaoMetros} m` : ""
              }).`
            );
          }
        } else if (leitura.codigoErro === "PERMISSION_DENIED") {
          setPermissaoGps("denied");
          if (ehIOS) {
            setMostrarGuiaIOS(true);
          }
          if (mostrarFeedback && onFeedbackGps) {
            onFeedbackGps(
              "erro",
              ehIOS ? "Localização Bloqueada no iPhone" : "Autorização de Localização Negada",
              ehIOS
                ? "No Safari/iPhone toque em 'aA' > Ajustes do Site > Localização > Permitir, ou libere em Ajustes > Privacidade > Serviços de Localização."
                : "Ative a localização nas configurações do navegador/aparelho e toque para tentar novamente."
            );
          }
        } else if (leitura.codigoErro === "UNSUPPORTED") {
          setPermissaoGps("unsupported");
          if (mostrarFeedback && onFeedbackGps) {
            onFeedbackGps(
              "erro",
              "GPS Não Suportado",
              "Este dispositivo ou navegador não oferece suporte à geolocalização."
            );
          }
        } else {
          const permAtual = await consultarPermissaoGps();
          setPermissaoGps(permAtual);
          if (ehIOS) {
            setMostrarGuiaIOS(true);
          }
          if (mostrarFeedback && onFeedbackGps) {
            onFeedbackGps(
              "aviso",
              "Sinal GPS Indisponível",
              leitura.erroMensagem || "Verifique se o GPS do dispositivo está ligado e tente novamente."
            );
          }
        }
        return leitura;
      } finally {
        setVerificandoSinal(false);
      }
    },
    [sedeAtiva, onFeedbackGps, ehIOS]
  );

  useEffect(() => {
    let ativo = true;
    let permObj: PermissionStatus | null = null;
    let handleChange: (() => void) | null = null;

    const inicializarGps = async () => {
      const status = await consultarPermissaoGps();
      if (!ativo) return;
      setPermissaoGps(status);

      // No iPhone (iOS), NUNCA dispara getCurrentPosition automaticamente sem gesto de toque
      // a menos que a permissão já esteja explicitamente em "granted".
      const deveAutoCapturar = status === "granted" || (!ehIOS && status === "unknown");
      if (deveAutoCapturar) {
        setVerificandoSinal(true);
        const leitura = await capturarGeolocalizacaoTempoReal(
          status === "granted" ? 9000 : 4000,
          sedeAtiva
        );
        if (!ativo) return;
        setLeituraGps(leitura);
        if (leitura.status === "sucesso") {
          setPermissaoGps("granted");
        } else if (leitura.codigoErro === "PERMISSION_DENIED") {
          setPermissaoGps("denied");
        } else if (leitura.codigoErro === "UNSUPPORTED") {
          setPermissaoGps("unsupported");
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
              solicitarAutorizacaoLocalizacao(false);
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
  }, [colaboradorId, sedeAtiva.lat, sedeAtiva.lon, sedeAtiva.raioPermitidoMetros, ehIOS]);

  // Identifica automaticamente qual é a próxima batida pendente
  const proximaEtapa: EtapaBatidaConfig | null =
    ETAPAS_BATIDA.find((etapa) => !batidaDoDia?.[etapa.campo]) || null;

  const totalBatidasHoje = ETAPAS_BATIDA.filter((etapa) =>
    Boolean(batidaDoDia?.[etapa.campo])
  ).length;

  const gpsAutorizadoEAtivo =
    leituraGps?.status === "sucesso" && leituraGps.lat !== undefined && leituraGps.lon !== undefined;

  const executarBatida = async (campo: CampoPortalBatida) => {
    if (campoCapturando) return;
    // Chamada síncrona imediata antes de setState para garantir prompt no iOS sem travar caso sem sinal
    const promiseGps = capturarGeolocalizacaoTempoReal(gpsAutorizadoEAtivo ? 8000 : 5000, sedeAtiva);
    setCampoCapturando(campo);
    try {
      const gpsNoMomentoDoClique = await promiseGps;
      setLeituraGps(gpsNoMomentoDoClique);

      if (gpsNoMomentoDoClique.status === "sucesso") {
        setPermissaoGps("granted");
        setMostrarGuiaIOS(false);
      } else if (gpsNoMomentoDoClique.codigoErro === "PERMISSION_DENIED") {
        setPermissaoGps("denied");
        if (ehIOS) setMostrarGuiaIOS(true);
      } else if (gpsNoMomentoDoClique.codigoErro === "UNSUPPORTED") {
        setPermissaoGps("unsupported");
      }

      const capturaValida =
        gpsNoMomentoDoClique.status === "sucesso" &&
        gpsNoMomentoDoClique.lat !== undefined &&
        gpsNoMomentoDoClique.lon !== undefined;

      if (exigirLocalizacaoObrigatoria && !capturaValida) {
        if (onFeedbackGps) {
          onFeedbackGps(
            "erro",
            "Localização Obrigatória",
            gpsNoMomentoDoClique.erroMensagem ||
              (ehIOS
                ? "A empresa exige localização GPS ativa para registrar o ponto. Libere a localização no iPhone e tente novamente."
                : "A empresa exige localização GPS ativa para registrar o ponto. Autorize o GPS no navegador e tente novamente.")
          );
        }
        return;
      }

      await onRegistrarBatidaComGps(campo, gpsNoMomentoDoClique);
    } finally {
      setCampoCapturando(null);
    }
  };

  const buscandoGps = verificandoSinal || campoCapturando !== null;
  const bloqueadoNoNavegador =
    permissaoGps === "denied" || leituraGps?.codigoErro === "PERMISSION_DENIED";
  const precisaAutorizarGps =
    !gpsAutorizadoEAtivo &&
    (permissaoGps === "prompt" ||
      permissaoGps === "denied" ||
      permissaoGps === "unsupported" ||
      leituraGps?.status === "erro" ||
      !leituraGps);

  const obterComprovanteDaEtapa = (tipoBatida: ComprovantePonto["tipoBatida"]) => {
    const daEtapa = comprovantesDoDia.filter((c) => c.tipoBatida === tipoBatida);
    if (daEtapa.length === 0) return undefined;
    return daEtapa.sort((a, b) =>
      String(b.timestampIso || "").localeCompare(String(a.timestampIso || ""))
    )[0];
  };

  const urlAtual = typeof window !== "undefined" ? window.location.href : "";

  return (
    <div className="space-y-5">
      {/* Aviso + Botão de Autorização Forçada da Localização (com suporte dedicado para iPhone/iOS) */}
      {precisaAutorizarGps && !buscandoGps && (
        <div
          className={`rounded-2xl p-4 border space-y-3 text-xs ${
            exigirLocalizacaoObrigatoria
              ? "bg-rose-950/35 border-rose-500/40 text-rose-100"
              : "bg-slate-900/70 border-slate-700/80 text-slate-300"
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {ehIOS ? (
                <Smartphone
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    exigirLocalizacaoObrigatoria ? "text-rose-400" : "text-amber-400"
                  }`}
                />
              ) : (
                <ShieldAlert
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    exigirLocalizacaoObrigatoria ? "text-rose-400" : "text-amber-400"
                  }`}
                />
              )}
              <div className="space-y-0.5">
                <div className="font-bold text-white flex flex-wrap items-center gap-2">
                  <span>
                    {exigirLocalizacaoObrigatoria
                      ? "Localização obrigatória para registrar o ponto"
                      : "Localização não disponível"}
                  </span>
                  {exigirLocalizacaoObrigatoria && (
                    <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/30 text-rose-300 text-[10px] font-bold uppercase tracking-wide">
                      Exigida pelo Adm
                    </span>
                  )}
                </div>
                <p className="text-[11px] opacity-90 leading-relaxed">
                  {exigirLocalizacaoObrigatoria
                    ? bloqueadoNoNavegador
                      ? ehIOS
                        ? "O registro de ponto está bloqueado até que o GPS seja liberado no iPhone. Siga os passos abaixo e clique em Forçar GPS Novamente."
                        : "O registro de ponto está bloqueado até que a localização seja permitida no navegador. Libere o acesso e tente novamente."
                      : ehIOS
                      ? "A empresa exige a localização para bater o ponto. Toque em 'Forçar Autorização (iPhone)' ou no botão de registro para autorizar o GPS."
                      : "A empresa exige a localização GPS ativa para bater o ponto. Toque ao lado para autorizar antes de registrar."
                    : bloqueadoNoNavegador
                    ? ehIOS
                      ? "O registro de ponto está liberado normalmente sem localização. Caso deseje capturar a distância da sede no iPhone, libere nos ajustes abaixo e clique em Forçar GPS Novamente."
                      : "O registro de ponto está liberado normalmente sem localização. Caso deseje capturar a distância da sede, libere a permissão no navegador e tente novamente."
                    : ehIOS
                    ? "O registro de ponto está liberado normalmente sem localização. Se quiser ativar o GPS no iPhone, toque em 'Forçar Autorização (iPhone)'."
                    : "O registro de ponto está liberado normalmente sem localização. Caso queira medir a distância da sede, toque ao lado para ativar o GPS."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => solicitarAutorizacaoLocalizacao(true)}
                disabled={buscandoGps}
                className="px-4 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>
                  {ehIOS
                    ? bloqueadoNoNavegador
                      ? "Forçar GPS Novamente"
                      : "Forçar Autorização (iPhone)"
                    : bloqueadoNoNavegador
                    ? "Tentar Novamente"
                    : "Ativar Localização (GPS)"}
                </span>
              </button>

              {ehIOS && (
                <button
                  type="button"
                  onClick={() => setMostrarGuiaIOS((prev) => !prev)}
                  className="px-3 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-[11px] cursor-pointer"
                >
                  {mostrarGuiaIOS ? "Ocultar Passos iOS" : "Como Liberar no iPhone"}
                </button>
              )}
            </div>
          </div>

          {/* Alerta especial se estiver no iPhone dentro de um iframe (bloqueio do WebKit) */}
          {ehIOS && dentroDeIframe && urlAtual && (
            <div className="bg-slate-950/70 border border-sky-500/30 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[11px] text-sky-200">
              <span>
                O iPhone costuma bloquear o pedido de GPS quando o sistema está aberto dentro de uma janela incorporada. Abra direto no Safari para liberar a autorização:
              </span>
              <a
                href={urlAtual}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Abrir Direto no Safari</span>
              </a>
            </div>
          )}

          {/* Guia passo a passo para desbloquear localização no iPhone / Safari / Tela de Início */}
          {(mostrarGuiaIOS || (ehIOS && bloqueadoNoNavegador)) && (
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2 text-[11px] text-slate-200">
              <div className="font-bold text-white flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-sky-400" />
                <span>Passo a passo para forçar a liberação no iPhone:</span>
              </div>
              <ol className="list-decimal list-inside space-y-1 text-slate-300 leading-relaxed">
                {!emPWA ? (
                  <li>
                    Na barra de endereço do <strong>Safari</strong>, toque em <strong className="text-white">aA</strong> (ou no ícone de ajustes ao lado do link) → <strong className="text-white">Ajustes do Site</strong> → <strong className="text-white">Localização</strong> → selecione <strong className="text-emerald-400">Permitir</strong> (ou <em>Perguntar</em>).
                  </li>
                ) : (
                  <li>
                    Se estiver pelo ícone na Tela de Início e não pedir permissão, abra o sistema pelo navegador <strong>Safari</strong> ou verifique os Ajustes do iPhone abaixo.
                  </li>
                )}
                <li>
                  No iPhone, acesse <strong className="text-white">Ajustes</strong> → <strong className="text-white">Privacidade e Segurança</strong> → <strong className="text-white">Serviços de Localização</strong> (deve estar <strong className="text-emerald-400">Ativado</strong>) → <strong className="text-white">Sites do Safari</strong> → marque <strong className="text-emerald-400">Durante o Uso do App</strong> ou <em>Perguntar</em>.
                </li>
                <li>
                  Volte aqui e toque em <strong className="text-amber-300">Forçar GPS Novamente</strong>.
                </li>
              </ol>
            </div>
          )}
        </div>
      )}

      {/* 1. Terminal Central: Relógio + Ação Principal com GPS Integrado */}
      <div className="bg-slate-950/70 border border-slate-800 rounded-3xl p-6 sm:p-8 flex flex-col items-center justify-center text-center space-y-5 shadow-inner relative overflow-hidden">
        {/* Glow sutil */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 bg-sky-500/5 rounded-full blur-3xl pointer-events-none" />

        {/* Relógio Digital */}
        <RelogioPortalAtual />

        {/* Botão de Ação Principal (Hero Action) + Botão de Autorização/Atualização de Localização */}
        <div className="w-full max-w-sm space-y-3">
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
                  <span>Registrando ponto...</span>
                </>
              ) : (
                <>
                  <Navigation className="w-5 h-5" />
                  <span>{`Registrar ${proximaEtapa.titulo}`}</span>
                </>
              )}
            </button>
          ) : (
            <div className="py-3 px-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold flex items-center justify-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Jornada Completa: 4 de 4 batidas registradas hoje!</span>
            </div>
          )}

          {/* Status do GPS + Botão dedicado para solicitar/atualizar permissão de localização */}
          <div className="flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
            {buscandoGps ? (
              <span className="flex items-center gap-1.5 text-sky-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Solicitando localização do dispositivo...</span>
              </span>
            ) : gpsAutorizadoEAtivo && leituraGps ? (
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-slate-300">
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
                <button
                  type="button"
                  disabled={buscandoGps}
                  onClick={() => solicitarAutorizacaoLocalizacao(true)}
                  className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-slate-300 hover:text-white text-[11px] transition-colors disabled:opacity-40 cursor-pointer"
                  title="Atualizar sinal GPS e distância da sede"
                >
                  <RefreshCw className={`w-3 h-3 ${verificandoSinal ? "animate-spin" : ""}`} />
                  <span>Atualizar GPS</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span
                  className={`flex items-center gap-1.5 ${
                    exigirLocalizacaoObrigatoria ? "text-rose-300 font-semibold" : "text-amber-400"
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {exigirLocalizacaoObrigatoria
                      ? "GPS obrigatório · Autorize para bater o ponto"
                      : "Localização não disponível"}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={buscandoGps}
                  onClick={() => solicitarAutorizacaoLocalizacao(true)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-bold transition-colors disabled:opacity-40 cursor-pointer ${
                    exigirLocalizacaoObrigatoria
                      ? "bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border-rose-500/40"
                      : "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30"
                  }`}
                >
                  <MapPin className="w-3 h-3" />
                  <span>
                    {ehIOS ? "Forçar Localização no iPhone" : "Ativar Localização (GPS)"}
                  </span>
                </button>
              </div>
            )}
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
                          <div
                            className="flex items-center gap-1 text-slate-400 truncate"
                            title="Localização não disponível"
                          >
                            <MapPin className="w-3 h-3 shrink-0 opacity-60" />
                            <span className="truncate">Localização não disponível</span>
                          </div>
                        )}
                        {distanciaEtapa !== undefined && precisaoEtapa !== undefined && (
                          <div className="text-[9px] text-slate-500 truncate">
                            {dentroSedeEtapa === false ? "Local externo" : "Na sede"} · ±{precisaoEtapa}m
                          </div>
                        )}
                      </>
                    ) : ehProxima ? (
                      <span className="text-sky-300 font-medium">Clique para bater</span>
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
