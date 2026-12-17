export type NivelPrecisaoGps = "alta" | "media" | "baixa" | "indisponivel";
export type StatusCapturaGps = "ocioso" | "capturando" | "sucesso" | "erro";
export type PermissaoGpsStatus = "granted" | "prompt" | "denied" | "unsupported" | "unknown";
export type CodigoErroGps = "PERMISSION_DENIED" | "POSITION_UNAVAILABLE" | "TIMEOUT" | "UNSUPPORTED";

export interface SedeEmpresaConfig {
  nome: string;
  lat: number;
  lon: number;
  raioPermitidoMetros: number;
  exigirLocalizacaoObrigatoria?: boolean;
}

export interface LeituraGeolocalizacao {
  lat?: number;
  lon?: number;
  precisaoMetros?: number;
  nivelPrecisao: NivelPrecisaoGps;
  rotuloPrecisao: string;
  descricaoPrecisao: string;
  distanciaMetros?: number;
  dentroDaSede?: boolean;
  sedeNome?: string;
  endereco: string;
  capturadaEmIso: string;
  capturadaHoraTexto: string;
  status: StatusCapturaGps;
  codigoErro?: CodigoErroGps;
  erroMensagem?: string;
  fonte: "gps_tempo_real" | "fallback_sem_gps";
}

export const SEDE_EMPRESA_PADRAO: SedeEmpresaConfig = {
  nome: "Base Tupaciguara MG — Rua Modesto Alves Prudente, 266",
  lat: -18.59969,
  lon: -48.016335,
  raioPermitidoMetros: 200,
  exigirLocalizacaoObrigatoria: false,
};

export function isDispositivoIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent.toLowerCase();
  return (
    /iphone|ipad|ipod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function isDentroDeIframe(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isPWAStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)")?.matches === true ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/**
 * Consulta o estado atual da permissão de GPS no navegador (sem disparar registro de ponto).
 */
export async function consultarPermissaoGps(): Promise<PermissaoGpsStatus> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return "unsupported";
  }
  try {
    if ("permissions" in navigator && typeof navigator.permissions?.query === "function") {
      const status = await navigator.permissions.query({ name: "geolocation" as PermissionName });
      if (status.state === "granted" || status.state === "prompt" || status.state === "denied") {
        return status.state;
      }
    }
  } catch {
    // Alguns navegadores móveis (especialmente iOS Safari) não suportam permissions.query('geolocation')
  }
  return "unknown";
}

/**
 * Calcula a distância em metros entre duas coordenadas (fórmula de Haversine).
 */
export function calcularDistanciaMetros(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Classifica o nível de precisão do sinal GPS com base no raio de erro em metros.
 */
export function classificarPrecisaoGps(precisaoMetros?: number): {
  nivel: NivelPrecisaoGps;
  rotulo: string;
  descricao: string;
} {
  if (
    precisaoMetros === undefined ||
    precisaoMetros === null ||
    Number.isNaN(precisaoMetros)
  ) {
    return {
      nivel: "indisponivel",
      rotulo: "GPS Indisponível",
      descricao: "Não foi possível obter a precisão do sinal de localização.",
    };
  }

  const metros = Math.round(precisaoMetros);

  if (metros <= 25) {
    return {
      nivel: "alta",
      rotulo: "Sinal Forte · Alta Precisão",
      descricao: `Localização exata por satélite/GPS (margem de ±${metros} m).`,
    };
  }

  if (metros <= 100) {
    return {
      nivel: "media",
      rotulo: "Sinal Moderado · Precisão Média",
      descricao: `Localização aproximada por Wi-Fi/rede móvel (margem de ±${metros} m).`,
    };
  }

  return {
    nivel: "baixa",
    rotulo: "Sinal Fraco · Baixa Precisão",
    descricao: `Sinal impreciso por antena/IP (margem de ±${metros} m). Aproxime-se de área aberta se possível.`,
  };
}

export function formatarDistanciaLegivel(
  distanciaMetros?: number,
  incluirSufixoSede = true
): string {
  if (
    distanciaMetros === undefined ||
    distanciaMetros === null ||
    Number.isNaN(distanciaMetros)
  ) {
    return "Distância não medida";
  }
  const arredondado = Math.max(0, Math.round(distanciaMetros));
  const sufixo = incluirSufixoSede ? " da sede" : "";
  if (arredondado >= 1000) {
    const km = arredondado / 1000;
    const textoKm = km >= 10 ? km.toFixed(1) : km.toFixed(2);
    return `${textoKm.replace(".", ",")} km${sufixo}`;
  }
  return `${arredondado} m${sufixo}`;
}

export function formatarDistanciaCurta(distanciaMetros?: number): string {
  if (
    distanciaMetros === undefined ||
    distanciaMetros === null ||
    Number.isNaN(distanciaMetros)
  ) {
    return "";
  }
  const arredondado = Math.max(0, Math.round(distanciaMetros));
  if (arredondado >= 1000) {
    return `${(arredondado / 1000).toFixed(1).replace(".", ",")}km`;
  }
  return `${arredondado}m`;
}

/**
 * Captura a geolocalização do dispositivo em tempo real no momento exato da chamada.
 * Faz chamada síncrona inicial para preservar gesto do usuário (iOS Safari / PWA)
 * e realiza fallback automático caso alta precisão expire em ambientes internos.
 */
export function capturarGeolocalizacaoTempoReal(
  timeoutMs = 10000,
  sede?: Partial<SedeEmpresaConfig>
): Promise<LeituraGeolocalizacao> {
  return new Promise((resolve) => {
    const agora = new Date();
    const horaTexto = agora.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

    const sedeAlvo: SedeEmpresaConfig = {
      nome: sede?.nome?.trim() || SEDE_EMPRESA_PADRAO.nome,
      lat:
        typeof sede?.lat === "number" && !Number.isNaN(sede.lat)
          ? sede.lat
          : SEDE_EMPRESA_PADRAO.lat,
      lon:
        typeof sede?.lon === "number" && !Number.isNaN(sede.lon)
          ? sede.lon
          : SEDE_EMPRESA_PADRAO.lon,
      raioPermitidoMetros:
        typeof sede?.raioPermitidoMetros === "number" &&
        !Number.isNaN(sede.raioPermitidoMetros) &&
        sede.raioPermitidoMetros > 0
          ? sede.raioPermitidoMetros
          : SEDE_EMPRESA_PADRAO.raioPermitidoMetros,
    };

    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      resolve({
        nivelPrecisao: "indisponivel",
        rotuloPrecisao: "GPS Não Suportado",
        descricaoPrecisao: "Este navegador ou dispositivo não oferece suporte à API de geolocalização.",
        endereco: "Localização não disponível",
        capturadaEmIso: agora.toISOString(),
        capturadaHoraTexto: horaTexto,
        status: "erro",
        codigoErro: "UNSUPPORTED",
        erroMensagem: "Localização não disponível neste dispositivo.",
        fonte: "fallback_sem_gps",
      });
      return;
    }

    let finalizado = false;
    let watchIdAtivo: number | null = null;
    let watchTimer: ReturnType<typeof setTimeout> | null = null;
    let masterTimer: ReturnType<typeof setTimeout> | null = null;

    const limparTimersEWatch = () => {
      if (masterTimer !== null) {
        clearTimeout(masterTimer);
        masterTimer = null;
      }
      if (watchTimer !== null) {
        clearTimeout(watchTimer);
        watchTimer = null;
      }
      if (watchIdAtivo !== null) {
        try {
          navigator.geolocation.clearWatch(watchIdAtivo);
        } catch {
          // ignore
        }
        watchIdAtivo = null;
      }
    };

    const finalizarComSucesso = (position: GeolocationPosition) => {
      if (finalizado) return;
      finalizado = true;
      limparTimersEWatch();

      const capturaMomento = new Date();
      const capturaHora = capturaMomento.toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      const lat = Number(position.coords.latitude.toFixed(6));
      const lon = Number(position.coords.longitude.toFixed(6));
      const precisaoMetros = Math.max(1, Math.round(position.coords.accuracy));
      const classificacao = classificarPrecisaoGps(precisaoMetros);
      const distanciaMetros = calcularDistanciaMetros(
        lat,
        lon,
        sedeAlvo.lat,
        sedeAlvo.lon
      );
      const dentroDaSede = distanciaMetros <= sedeAlvo.raioPermitidoMetros;
      const distanciaTxt = formatarDistanciaLegivel(distanciaMetros);

      const endereco = dentroDaSede
        ? `${sedeAlvo.nome} (${distanciaTxt} · GPS ±${precisaoMetros} m)`
        : `Lat ${lat.toFixed(5)}, Lon ${lon.toFixed(5)} (${distanciaTxt})`;

      resolve({
        lat,
        lon,
        precisaoMetros,
        nivelPrecisao: classificacao.nivel,
        rotuloPrecisao: classificacao.rotulo,
        descricaoPrecisao: classificacao.descricao,
        distanciaMetros,
        dentroDaSede,
        sedeNome: sedeAlvo.nome,
        endereco,
        capturadaEmIso: capturaMomento.toISOString(),
        capturadaHoraTexto: capturaHora,
        status: "sucesso",
        fonte: "gps_tempo_real",
      });
    };

    const finalizarComErro = (error: GeolocationPositionError | { code: number }) => {
      if (finalizado) return;
      finalizado = true;
      limparTimersEWatch();

      const erroMomento = new Date();
      const erroHora = erroMomento.toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      let codigoErro: CodigoErroGps = "POSITION_UNAVAILABLE";
      let erroMensagem = "Não foi possível capturar a localização GPS.";
      if (error.code === 1) {
        codigoErro = "PERMISSION_DENIED";
        erroMensagem = isDispositivoIOS()
          ? "Localização não autorizada no iPhone. Libere em Ajustes do Site (aA) ou em Ajustes > Privacidade > Serviços de Localização > Sites do Safari."
          : "Autorização de GPS negada. Libere a localização nas configurações do navegador para registrar o ponto.";
      } else if (error.code === 2) {
        codigoErro = "POSITION_UNAVAILABLE";
        erroMensagem = "Sinal GPS indisponível no dispositivo neste momento. Ative a localização do aparelho e tente novamente.";
      } else if (error.code === 3) {
        codigoErro = "TIMEOUT";
        erroMensagem = "Tempo esgotado ao aguardar o sinal de satélite GPS. Tente novamente.";
      }

      resolve({
        nivelPrecisao: "indisponivel",
        rotuloPrecisao:
          codigoErro === "PERMISSION_DENIED" ? "GPS Não Autorizado" : "GPS Indisponível",
        descricaoPrecisao: erroMensagem,
        endereco: "Localização não disponível",
        capturadaEmIso: erroMomento.toISOString(),
        capturadaHoraTexto: erroHora,
        status: "erro",
        codigoErro,
        erroMensagem,
        fonte: "fallback_sem_gps",
      });
    };

    const orcamentoTotal = Math.max(2500, timeoutMs);
    const inicioCaptura = Date.now();
    masterTimer = setTimeout(() => {
      finalizarComErro({ code: 3 });
    }, orcamentoTotal + 400);

    const timeoutAltaPrecisao = Math.max(2000, Math.round(orcamentoTotal * 0.55));

    // Chamada síncrona imediata para disparar o prompt nativo dentro do gesto de clique (essencial no iOS)
    navigator.geolocation.getCurrentPosition(
      finalizarComSucesso,
      (error) => {
        if (finalizado) return;
        if (error.code === error.PERMISSION_DENIED) {
          finalizarComErro(error);
          return;
        }
        const restante1 = orcamentoTotal - (Date.now() - inicioCaptura);
        if (restante1 <= 400) {
          finalizarComErro(error);
          return;
        }
        // Fallback para iPhone / ambientes internos quando alta precisão dá timeout ou position unavailable
        navigator.geolocation.getCurrentPosition(
          finalizarComSucesso,
          (fallbackError) => {
            if (finalizado) return;
            if (fallbackError.code === fallbackError.PERMISSION_DENIED) {
              finalizarComErro(fallbackError);
              return;
            }
            const restante2 = orcamentoTotal - (Date.now() - inicioCaptura);
            if (restante2 <= 400) {
              finalizarComErro(fallbackError);
              return;
            }
            // Última tentativa com watchPosition curto dentro do prazo restante
            watchTimer = setTimeout(() => {
              finalizarComErro(fallbackError);
            }, restante2);

            try {
              watchIdAtivo = navigator.geolocation.watchPosition(
                finalizarComSucesso,
                finalizarComErro,
                {
                  enableHighAccuracy: false,
                  maximumAge: 60000,
                }
              );
            } catch {
              finalizarComErro(fallbackError);
            }
          },
          {
            enableHighAccuracy: false,
            timeout: Math.max(1200, Math.round(restante1 * 0.65)),
            maximumAge: 60000,
          }
        );
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutAltaPrecisao,
        maximumAge: 15000,
      }
    );
  });
}
