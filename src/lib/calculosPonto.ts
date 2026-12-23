export interface BatidaDia {
  dia: number;
  dataStr: string; // Ex: "01/10/2026"
  diaSemana: "Seg" | "Ter" | "Qua" | "Qui" | "Sex" | "Sáb" | "Dom";
  entrada1: string; // "08:00"
  saida1: string;   // "12:00"
  entrada2: string; // "13:00"
  saida2: string;   // "17:00"
  entrada3?: string; // Noite Entrada (ex: "22:00")
  saida3?: string;   // Noite Saída (ex: "05:00")
  observacao?: string; // "Normal", "DSR", "Feriado", "Atestado", "Falta", "Abono", etc.
  ehFeriado?: boolean;
  folgaCompensatoria?: boolean;
  // Campos de abono (dia integral ou horas parciais com motivo visível na folha):
  tipoAbono?: "integral" | "horas";
  minutosAbono?: number;
  motivoAbono?: string;
  // Campos calculados:
  minutosTrabalhados?: number;
  minutosJornadaNominal?: number;
  minutosIntervaloAlmoco?: number;
  minutosAlmocoSuprimido?: number;
  minutosBancoCredito?: number;
  minutosBancoDebito?: number;
  minutosHE50?: number;
  minutosHE100?: number;
  minutosNoturnos?: number;
}

export type DiasSemanaChave = "Seg" | "Ter" | "Qua" | "Qui" | "Sex" | "Sáb" | "Dom";

export interface HorarioDiaSemana {
  ativo: boolean; // se trabalha neste dia ou é folga/DSR
  entrada: string;
  almocoSaida: string;
  almocoRetorno: string;
  saida: string;
}

export interface HorarioTrabalhoColab {
  entrada: string; // Ex: "08:00"
  almocoSaida: string; // Ex: "12:00"
  almocoRetorno: string; // Ex: "13:00"
  saida: string; // Ex: "17:00"
  sabadoAtivo?: boolean;
  sabadoEntrada?: string;
  sabadoSaida?: string;
  sabadoComoDSR?: boolean; // Sobrescrita por escala/vigência: true = DSR (HE 100%), false = padrão (2h banco + HE 50%), undefined = segue critério global 5x2
  diferenciarPorDia?: boolean; // Se true, utiliza a grade diária abaixo
  diasSemanaConfig?: Partial<Record<DiasSemanaChave, HorarioDiaSemana>>;
}

export interface VigenciaEscalaColab {
  id: string;
  dataInicio: string; // "DD/MM/YYYY" (inclusive: válida a partir desta data)
  escalaId?: string;
  nomeEscala: string;
  horario: HorarioTrabalhoColab;
  observacao?: string;
  criadoEm?: string;
}

export interface EscalaCatalogoBasica {
  id: string;
  nome: string;
  tipo?: string;
  horario: HorarioTrabalhoColab;
}

export interface FeriadoFixo {
  id: string;
  dia: number; // 1 a 31
  mes: number; // 1 a 12 (1 = Jan, 12 = Dez)
  descricao: string;
  tipo: "Nacional" | "Municipal" | "Estadual";
}

export const FERIADOS_FIXOS_PADRAO: FeriadoFixo[] = [
  { id: "FER_01_01", dia: 1, mes: 1, descricao: "Confraternização Universal (Ano Novo)", tipo: "Nacional" },
  { id: "FER_21_04", dia: 21, mes: 4, descricao: "Tiradentes", tipo: "Nacional" },
  { id: "FER_01_05", dia: 1, mes: 5, descricao: "Dia Mundial do Trabalho", tipo: "Nacional" },
  { id: "FER_07_09", dia: 7, mes: 9, descricao: "Independência do Brasil", tipo: "Nacional" },
  { id: "FER_12_10", dia: 12, mes: 10, descricao: "Nossa Senhora Aparecida (Padroeira do Brasil)", tipo: "Nacional" },
  { id: "FER_02_11", dia: 2, mes: 11, descricao: "Finados", tipo: "Nacional" },
  { id: "FER_15_11", dia: 15, mes: 11, descricao: "Proclamação da República", tipo: "Nacional" },
  { id: "FER_20_11", dia: 20, mes: 11, descricao: "Dia Nacional de Zumbi e da Consciência Negra", tipo: "Nacional" },
  { id: "FER_25_12", dia: 25, mes: 12, descricao: "Natal", tipo: "Nacional" },
];

export interface CriteriosApuracao {
  limiteDiarioBancoMinutos: number; // 120 min (2h)
  fatorBancoHoras: number; // 1.0 (exato, sem acréscimo)
  sabadoNoBanco: boolean; // true
  limiteSabadoBancoMinutos: number; // 120 min (2 horas mantidas no banco de horas)
  percentualHESabadoExcedente: number; // 50% (demais horas pagas com acréscimo de 50%)
  minimoIntervaloAlmocoMinutos: number; // 60 min (1h)
  percentualAlmocoSuprimido: number; // 50%
  percentualHEAcima2h: number; // 50%
  percentualDomingoFeriado: number; // 100%
  percentualAdicionalNoturno: number; // 20%
  toleranciaMinutos: number; // 10 min
  jornadaPadraoMinutos: number; // 480 min (8h)
  sabadoComoDSR: boolean; // Nova legislação de escala 5x2 (Sábado como DSR / Hora 100%)
  feriadosFixos: FeriadoFixo[]; // Feriados fixos recorrentes anuais
}

export const CRITERIOS_PADRAO: CriteriosApuracao = {
  limiteDiarioBancoMinutos: 120, // 2 horas
  fatorBancoHoras: 1.0, // exato 1:1
  sabadoNoBanco: true,
  limiteSabadoBancoMinutos: 120, // 2 horas para o banco de horas
  percentualHESabadoExcedente: 50, // demais horas extras no sábado pagas a +50%
  minimoIntervaloAlmocoMinutos: 60, // 1 hora
  percentualAlmocoSuprimido: 50,
  percentualHEAcima2h: 50,
  percentualDomingoFeriado: 100,
  percentualAdicionalNoturno: 20,
  toleranciaMinutos: 10,
  jornadaPadraoMinutos: 480, // 8h
  sabadoComoDSR: false,
  feriadosFixos: FERIADOS_FIXOS_PADRAO,
};

export interface ResumoMensalFechamento {
  colaboradorNome: string;
  colaboradorCargo: string;
  colaboradorId?: string;
  mesAno: string;
  diasTrabalhados: number;
  diasFalta: number;
  diasAtestado: number;
  diasAbonados?: number;
  totalMinutosAbonados?: number;
  diasFerias: number;
  totalHorasTrabalhadasMinutos: number;
  totalHorasNominaisMinutos: number;
  // Banco de Horas
  saldoAnteriorBancoMinutos: number;
  bancoCreditosMesMinutos: number;
  bancoDebitosMesMinutos: number;
  saldoLiquidoMesMinutos: number;
  saldoAcumuladoFinalMinutos: number;
  // Horas Extras Pagas
  totalHE50Minutos: number; // Excedente > 2h + Supressão almoço
  totalHE100Minutos: number; // Domingos, Feriados e Sábados DSR sem folga
  totalHE100SabadoMinutos?: number; // Parcela da HE 100% originada especificamente em Sábado DSR (5x2)
  totalAdicionalNoturnoMinutos: number; // 22h às 05h
  sabadoComoDSRAtivo?: boolean; // Indica se o regime do colaborador aplica Sábado como DSR (5x2)
  // Estimativas financeiras
  salarioBase: number;
  valorHora: number;
  valorEstimadoHE50: number;
  valorEstimadoHE100: number;
  valorEstimadoHE100Sabado?: number; // Custo estimado somente da HE 100% de Sábado DSR
  valorEstimadoAdicNoturno: number;
  valorTotalProventosExtras: number;
  dias: BatidaDia[];
}

// Converte "HH:MM" para minutos a partir da meia-noite
export function horaParaMinutos(horaStr: string): number | null {
  if (!horaStr || typeof horaStr !== "string") return null;
  const limpo = horaStr.trim();
  if (!limpo || limpo === "-" || limpo === "--:--") return null;
  const partes = limpo.split(":");
  if (partes.length < 2) return null;
  const h = parseInt(partes[0], 10);
  const m = parseInt(partes[1], 10);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

// Converte minutos para "HH:MM"
export function minutosParaHora(minutosTotal: number, mostrarSinal = false): string {
  if (minutosTotal === null || minutosTotal === undefined || isNaN(minutosTotal)) return "00:00";
  const sinal = minutosTotal < 0 ? "-" : mostrarSinal && minutosTotal > 0 ? "+" : "";
  const abs = Math.abs(Math.round(minutosTotal));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sinal}${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

// Converte minutos para string formatada "00h 00m"
export function minutosParaTextoExtenso(minutosTotal: number, mostrarSinal = true): string {
  if (minutosTotal === null || minutosTotal === undefined || isNaN(minutosTotal)) return "00h 00m";
  const sinal = minutosTotal < 0 ? "-" : mostrarSinal && minutosTotal > 0 ? "+" : "";
  const abs = Math.abs(Math.round(minutosTotal));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sinal}${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
}

// Converte minutos para valor decimal (ex: 90 min = 1.50)
export function minutosParaDecimal(minutos: number): number {
  if (!minutos || isNaN(minutos)) return 0;
  return Math.round((minutos / 60) * 100) / 100;
}

// Calcula duração entre dois horários em minutos (suporta virada de noite)
export function calcularDuracaoMinutos(inicioStr: string, fimStr: string): number {
  const ini = horaParaMinutos(inicioStr);
  const fim = horaParaMinutos(fimStr);
  if (ini === null || fim === null) return 0;
  if (fim >= ini) {
    return fim - ini;
  } else {
    // Virada de noite (ex: 22:00 às 02:00)
    return (1440 - ini) + fim;
  }
}

// Calcula minutos trabalhados na janela noturna (22:00 às 05:00)
export function calcularMinutosNoturnos(inicioStr: string, fimStr: string): number {
  const ini = horaParaMinutos(inicioStr);
  const fim = horaParaMinutos(fimStr);
  if (ini === null || fim === null) return 0;

  let minutosNoturnos = 0;
  let atual = ini;
  const fimAjustado = fim >= ini ? fim : fim + 1440;

  while (atual < fimAjustado) {
    const minDoDia = atual % 1440;
    // Janela 1: 22:00 (1320) até 24:00 (1440)
    // Janela 2: 00:00 (0) até 05:00 (300)
    if (minDoDia >= 1320 || minDoDia < 300) {
      minutosNoturnos++;
    }
    atual++;
  }

  return minutosNoturnos;
}

export function ordenarVigenciasEscala(
  vigencias?: VigenciaEscalaColab[]
): VigenciaEscalaColab[] {
  if (!Array.isArray(vigencias) || vigencias.length === 0) return [];
  return [...vigencias]
    .filter((v) => v && v.dataInicio && parseDataParaUtcMs(v.dataInicio) !== null)
    .sort((a, b) => {
      const msA = parseDataParaUtcMs(a.dataInicio) || 0;
      const msB = parseDataParaUtcMs(b.dataInicio) || 0;
      if (msA !== msB) return msA - msB;
      return String(a.criadoEm || "").localeCompare(String(b.criadoEm || ""));
    });
}

export function resolverHorarioParaData(params: {
  dataStr?: string; // "DD/MM/YYYY"
  horarioPadrao?: HorarioTrabalhoColab;
  escalaIdPadrao?: string;
  historicoEscalas?: VigenciaEscalaColab[];
  escalasCatalogo?: EscalaCatalogoBasica[];
}): {
  horario?: HorarioTrabalhoColab;
  escalaId?: string;
  nomeEscala?: string;
  vigenciaAplicada?: VigenciaEscalaColab;
} {
  const {
    dataStr,
    horarioPadrao,
    escalaIdPadrao,
    historicoEscalas,
    escalasCatalogo,
  } = params;

  const ordenadas = ordenarVigenciasEscala(historicoEscalas);
  const escalaPadraoCat = escalaIdPadrao
    ? escalasCatalogo?.find((e) => e.id === escalaIdPadrao)
    : undefined;

  if (ordenadas.length === 0) {
    return {
      horario: escalaPadraoCat?.horario || horarioPadrao,
      escalaId: escalaIdPadrao,
      nomeEscala: escalaPadraoCat?.nome,
      vigenciaAplicada: undefined,
    };
  }

  let dataAlvoMs = dataStr ? parseDataParaUtcMs(dataStr) : null;
  if (dataAlvoMs === null) {
    const hoje = new Date();
    dataAlvoMs = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  }

  let escolhida: VigenciaEscalaColab | undefined;
  for (const vig of ordenadas) {
    const vigMs = parseDataParaUtcMs(vig.dataInicio);
    if (vigMs !== null && vigMs <= dataAlvoMs) {
      escolhida = vig;
    }
  }

  if (!escolhida) {
    // Data anterior à primeira vigência registrada: usa o padrão anterior se disponível
    return {
      horario: horarioPadrao || escalaPadraoCat?.horario || ordenadas[0]?.horario,
      escalaId: escalaIdPadrao,
      nomeEscala: escalaPadraoCat?.nome,
      vigenciaAplicada: undefined,
    };
  }

  const escalaVigCat = escolhida.escalaId
    ? escalasCatalogo?.find((e) => e.id === escolhida!.escalaId)
    : undefined;

  return {
    horario: escolhida.horario || escalaVigCat?.horario || horarioPadrao,
    escalaId: escolhida.escalaId,
    nomeEscala: escolhida.nomeEscala || escalaVigCat?.nome || "Personalizada",
    vigenciaAplicada: escolhida,
  };
}

/**
 * Define se o Sábado deve ser tratado como DSR (HE 100%) para uma escala/dia específico.
 * Prioridade:
 *  1. Configuração explícita na escala/vigência (`horario.sabadoComoDSR === true | false`)
 *  2. Critério global `criterios.sabadoComoDSR` aplicado automaticamente apenas ao regime 5x2
 *     (ou, quando não houver escala no catálogo, a horários sem sábado habitual ativo).
 */
export function resolverSabadoComoDSR(params: {
  horario?: HorarioTrabalhoColab;
  tipoEscala?: string;
  criterios?: Pick<CriteriosApuracao, "sabadoComoDSR">;
}): boolean {
  const { horario, tipoEscala, criterios } = params;
  if (typeof horario?.sabadoComoDSR === "boolean") {
    return horario.sabadoComoDSR;
  }
  if (criterios?.sabadoComoDSR) {
    if (tipoEscala) {
      return tipoEscala === "5x2";
    }
    return !horario?.sabadoAtivo;
  }
  return false;
}

export interface ResumoEscalaPeriodoMes {
  escalaId?: string;
  nomeEscala: string;
  horario: HorarioTrabalhoColab;
  dataInicioEfetiva: string; // "DD/MM/YYYY" dentro ou antes do mês
  inicioNoMes: boolean; // true se a vigência começou exatamente durante este mês
  diaInicioNoMes?: number;
}

export function obterResumoEscalasNoMes(params: {
  mes: number;
  ano: number;
  horarioPadrao?: HorarioTrabalhoColab;
  escalaIdPadrao?: string;
  historicoEscalas?: VigenciaEscalaColab[];
  escalasCatalogo?: EscalaCatalogoBasica[];
}): ResumoEscalaPeriodoMes[] {
  const {
    mes,
    ano,
    horarioPadrao,
    escalaIdPadrao,
    historicoEscalas,
    escalasCatalogo,
  } = params;

  const inicioMesMs = Date.UTC(ano, mes - 1, 1);
  const totalDias = new Date(ano, mes, 0).getDate();
  const fimMesMs = Date.UTC(ano, mes - 1, totalDias);
  const primeiroDiaStr = `01/${String(mes).padStart(2, "0")}/${ano}`;

  const ordenadas = ordenarVigenciasEscala(historicoEscalas);
  if (ordenadas.length === 0) {
    const res = resolverHorarioParaData({
      dataStr: primeiroDiaStr,
      horarioPadrao,
      escalaIdPadrao,
      escalasCatalogo,
    });
    if (!res.horario) return [];
    return [
      {
        escalaId: res.escalaId,
        nomeEscala: res.nomeEscala || "Escala Padrão",
        horario: res.horario,
        dataInicioEfetiva: primeiroDiaStr,
        inicioNoMes: false,
      },
    ];
  }

  const lista: ResumoEscalaPeriodoMes[] = [];
  const inicialNoMes = resolverHorarioParaData({
    dataStr: primeiroDiaStr,
    horarioPadrao,
    escalaIdPadrao,
    historicoEscalas: ordenadas,
    escalasCatalogo,
  });

  if (inicialNoMes.horario) {
    const inicioVigMs = inicialNoMes.vigenciaAplicada
      ? parseDataParaUtcMs(inicialNoMes.vigenciaAplicada.dataInicio)
      : null;
    const comecaDia1 =
      inicioVigMs !== null && inicioVigMs === inicioMesMs;
    lista.push({
      escalaId: inicialNoMes.escalaId,
      nomeEscala: inicialNoMes.nomeEscala || "Escala Anterior",
      horario: inicialNoMes.horario,
      dataInicioEfetiva: inicialNoMes.vigenciaAplicada?.dataInicio || primeiroDiaStr,
      inicioNoMes: comecaDia1,
      diaInicioNoMes: comecaDia1 ? 1 : undefined,
    });
  }

  ordenadas.forEach((vig) => {
    const vigMs = parseDataParaUtcMs(vig.dataInicio);
    if (vigMs === null) return;
    if (vigMs > inicioMesMs && vigMs <= fimMesMs) {
      const cat = vig.escalaId ? escalasCatalogo?.find((e) => e.id === vig.escalaId) : undefined;
      const dt = new Date(vigMs);
      lista.push({
        escalaId: vig.escalaId,
        nomeEscala: vig.nomeEscala || cat?.nome || "Personalizada",
        horario: vig.horario || cat?.horario || (horarioPadrao as HorarioTrabalhoColab),
        dataInicioEfetiva: normalizarDataParaDDMMYYYY(vig.dataInicio),
        inicioNoMes: true,
        diaInicioNoMes: dt.getUTCDate(),
      });
    }
  });

  return lista;
}

// Realiza a apuração diária e mensal completa segundo as regras A&C do WhatsApp
export function calcularFechamentoMensal(
  dias: BatidaDia[],
  criterios: CriteriosApuracao = CRITERIOS_PADRAO,
  dadosGerais: {
    colaboradorNome: string;
    colaboradorCargo: string;
    colaboradorId?: string;
    mesAno: string;
    salarioBase?: number;
    saldoAnteriorBancoMinutos?: number;
    jornadaDiariaMinutos?: number;
    horarioNominal?: HorarioTrabalhoColab;
    escalaIdPadrao?: string;
    historicoEscalas?: VigenciaEscalaColab[];
    escalasCatalogo?: EscalaCatalogoBasica[];
  }
): ResumoMensalFechamento {
  let totalTrabalhadas = 0;
  let totalNominais = 0;
  let totalBancoCreditos = 0;
  let totalBancoDebitos = 0;
  let totalHE50 = 0;
  let totalHE100 = 0;
  let totalHE100Sabado = 0;
  let algumSabadoComoDSR = false;
  let totalNoturno = 0;
  let diasTrabalhados = 0;
  let diasFalta = 0;
  let diasAtestado = 0;
  let diasAbonados = 0;
  let totalMinutosAbonados = 0;
  let diasFerias = 0;
  const [mesStrParse, anoStrParse] = (dadosGerais.mesAno || "").split("/");
  const mesNumero = parseInt(mesStrParse, 10) || (new Date().getMonth() + 1);
  const anoNumero = parseInt(anoStrParse, 10) || new Date().getFullYear();
  const hojeData = new Date();
  const hojeAno = hojeData.getFullYear();
  const hojeMes = hojeData.getMonth() + 1;
  const hojeDia = hojeData.getDate();

  const diasApurados: BatidaDia[] = dias.map((diaItem) => {
    const d = { ...diaItem };

    // 0. Verificar se é feriado fixo anual cadastrado nos critérios
    const feriadoFixo = criterios.feriadosFixos?.find((f) => f.dia === d.dia && f.mes === mesNumero);
    if (feriadoFixo) {
      d.ehFeriado = true;
      if (!d.observacao || d.observacao === "Normal" || d.observacao === "Folga") {
        d.observacao = `Feriado: ${feriadoFixo.descricao}`;
      }
    }

    // 1. Calcular tempo trabalhado no período da manhã, tarde e noite
    const duracaoManha = calcularDuracaoMinutos(d.entrada1, d.saida1);
    const duracaoTarde = calcularDuracaoMinutos(d.entrada2, d.saida2);
    const duracaoNoite = (d.entrada3 && d.saida3) ? calcularDuracaoMinutos(d.entrada3, d.saida3) : 0;
    const tempoTrabalhado = duracaoManha + duracaoTarde + duracaoNoite;
    d.minutosTrabalhados = tempoTrabalhado;

    // 2. Calcular intervalo de almoço
    const duracaoAlmoco = (d.saida1 && d.entrada2) ? calcularDuracaoMinutos(d.saida1, d.entrada2) : 0;
    d.minutosIntervaloAlmoco = duracaoAlmoco;

    // 3. Adicional Noturno (22:00 às 05:00)
    const noturnoManha = calcularMinutosNoturnos(d.entrada1, d.saida1);
    const noturnoTarde = calcularMinutosNoturnos(d.entrada2, d.saida2);
    const noturnoNoite = (d.entrada3 && d.saida3) ? calcularMinutosNoturnos(d.entrada3, d.saida3) : 0;
    const totalNoturnoDia = noturnoManha + noturnoTarde + noturnoNoite;
    d.minutosNoturnos = totalNoturnoDia;
    totalNoturno += totalNoturnoDia;

    // 4. Verificação de status do dia e se é dia futuro / em aberto
    const ehDiaFuturoOuHoje =
      anoNumero > hojeAno ||
      (anoNumero === hojeAno && mesNumero > hojeMes) ||
      (anoNumero === hojeAno && mesNumero === hojeMes && d.dia >= hojeDia);
    const temAlgumaBatidaNoDia = Boolean(
      d.entrada1 || d.saida1 || d.entrada2 || d.saida2 || d.entrada3 || d.saida3
    );

    const dataDiaNormalizada =
      d.dataStr ||
      `${String(d.dia).padStart(2, "0")}/${String(mesNumero).padStart(2, "0")}/${anoNumero}`;
    const resHorarioDia = resolverHorarioParaData({
      dataStr: dataDiaNormalizada,
      horarioPadrao: dadosGerais.horarioNominal,
      escalaIdPadrao: dadosGerais.escalaIdPadrao,
      historicoEscalas: dadosGerais.historicoEscalas,
      escalasCatalogo: dadosGerais.escalasCatalogo,
    });
    const horarioDoDia = resHorarioDia.horario || dadosGerais.horarioNominal;
    const escalaDoDiaObj = resHorarioDia.escalaId
      ? dadosGerais.escalasCatalogo?.find((e) => e.id === resHorarioDia.escalaId)
      : undefined;
    const sabadoEhDSRNoDia = resolverSabadoComoDSR({
      horario: horarioDoDia,
      tipoEscala: escalaDoDiaObj?.tipo,
      criterios,
    });
    if (d.diaSemana === "Sáb" && sabadoEhDSRNoDia) {
      algumSabadoComoDSR = true;
      if (
        !d.ehFeriado &&
        (!d.observacao ||
          d.observacao === "Folga" ||
          d.observacao === "Normal" ||
          d.observacao.toLowerCase().includes("sábado trabalhado"))
      ) {
        d.observacao = "DSR (Sáb. 5x2)";
      }
    }

    const cfgDia = horarioDoDia?.diferenciarPorDia
      ? horarioDoDia.diasSemanaConfig?.[d.diaSemana]
      : null;

    const obsLower = (d.observacao || "").toLowerCase();
    const ehFerias = obsLower.includes("férias") || obsLower.includes("ferias");
    const ehAtestadoLegado = !ehFerias && (obsLower.includes("atestado") || obsLower.includes("médico"));
    const ehAtestadoParcialLegado = ehAtestadoLegado && obsLower.includes("parcial");
    const ehAbonoHoras =
      !ehFerias &&
      (d.tipoAbono === "horas" ||
        (d.minutosAbono || 0) > 0 ||
        ehAtestadoParcialLegado ||
        obsLower.includes("horas abonadas") ||
        obsLower.includes("abono ("));
    const ehAbonoIntegral =
      !ehFerias &&
      !ehAbonoHoras &&
      (d.tipoAbono === "integral" ||
        (ehAtestadoLegado && !ehAtestadoParcialLegado) ||
        obsLower.includes("dia abonado") ||
        obsLower.includes("abono:"));
    const ehAtestado = ehAbonoIntegral || ehAbonoHoras;
    const ehFolgaOuDSR =
      obsLower.includes("folga") ||
      obsLower.includes("dsr") ||
      d.diaSemana === "Dom" ||
      (d.diaSemana === "Sáb" && sabadoEhDSRNoDia) ||
      Boolean(cfgDia && !cfgDia.ativo);

    if (ehFerias) {
      diasFerias++;
      d.minutosTrabalhados = 0;
      d.minutosIntervaloAlmoco = 0;
      d.minutosNoturnos = 0;
      d.minutosJornadaNominal = 0;
      d.minutosAlmocoSuprimido = 0;
      d.minutosBancoCredito = 0;
      d.minutosBancoDebito = 0;
      d.minutosHE50 = 0;
      d.minutosHE100 = 0;
      return d;
    }

    const ehFalta =
      obsLower.includes("falta") ||
      (!ehDiaFuturoOuHoje &&
        !temAlgumaBatidaNoDia &&
        tempoTrabalhado === 0 &&
        d.diaSemana !== "Sáb" &&
        d.diaSemana !== "Dom" &&
        !d.ehFeriado &&
        !ehFolgaOuDSR &&
        !ehAbonoIntegral &&
        !ehAbonoHoras);

    if (ehAbonoIntegral && ehAtestadoLegado) diasAtestado++;
    if (ehAbonoIntegral && !ehAtestadoLegado) diasAbonados++;
    if (ehAbonoHoras && ehAtestadoParcialLegado && !(d.minutosAbono || 0)) diasAtestado++;
    if (ehAbonoHoras && (d.minutosAbono || 0) > 0) totalMinutosAbonados += d.minutosAbono || 0;
    if (ehFalta) diasFalta++;
    if (tempoTrabalhado > 0) diasTrabalhados++;

    // 5. Determinar jornada nominal do dia (Feriados, férias, abono integral e dias futuros sem batidas têm jornada nominal = 0)
    // Considera a escala vigente na data específica do dia (suporta mudança de escala no meio do mês)
    let jornadaNominal = 0;

    if (!d.ehFeriado && !ehAbonoIntegral && !(ehAtestadoParcialLegado && !(d.minutosAbono || 0)) && !(ehDiaFuturoOuHoje && tempoTrabalhado === 0 && !obsLower.includes("falta"))) {
      if (cfgDia) {
        if (cfgDia.ativo) {
          const manha = calcularDuracaoMinutos(cfgDia.entrada, cfgDia.almocoSaida || cfgDia.saida);
          const tarde = (cfgDia.almocoRetorno && cfgDia.saida && cfgDia.almocoSaida !== cfgDia.saida)
            ? calcularDuracaoMinutos(cfgDia.almocoRetorno, cfgDia.saida)
            : 0;
          jornadaNominal = manha + tarde;
        } else {
          jornadaNominal = 0;
        }
      } else if (d.diaSemana !== "Sáb" && d.diaSemana !== "Dom" && !ehFolgaOuDSR) {
        if (horarioDoDia?.entrada && horarioDoDia?.saida) {
          const manha = calcularDuracaoMinutos(horarioDoDia.entrada, horarioDoDia.almocoSaida || "12:00");
          const tarde = calcularDuracaoMinutos(horarioDoDia.almocoRetorno || "13:00", horarioDoDia.saida);
          jornadaNominal = manha + tarde;
        } else if (dadosGerais.jornadaDiariaMinutos) {
          jornadaNominal = dadosGerais.jornadaDiariaMinutos;
        } else {
          jornadaNominal = criterios.jornadaPadraoMinutos; // Ex: 480 min (8h)
        }
      }
    }
    d.minutosJornadaNominal = jornadaNominal;
    totalNominais += jornadaNominal;
    totalTrabalhadas += tempoTrabalhado;

    // Inicializar rubricas do dia
    let bancoCredito = 0;
    let bancoDebito = 0;
    let he50 = 0;
    let he100 = 0;
    let almocoSuprimido = 0;

    // CRITÉRIO: Supressão de almoço (< 1h)
    // "Tudo que for menor que 1 hora de almoço deve entrar como hora extra, daí esse tem que calcular como hora extra acrescida de 50%"
    if (tempoTrabalhado >= 360 && duracaoAlmoco > 0 && duracaoAlmoco < criterios.minimoIntervaloAlmocoMinutos) {
      almocoSuprimido = criterios.minimoIntervaloAlmocoMinutos - duracaoAlmoco;
      d.minutosAlmocoSuprimido = almocoSuprimido;
      he50 += almocoSuprimido;
    } else {
      d.minutosAlmocoSuprimido = 0;
    }

    // CRITÉRIO: Domingo, Feriado ou Sábado considerado DSR na escala do colaborador (Escala 5x2 - Hora 100%)
    if (d.ehFeriado || d.diaSemana === "Dom" || (d.diaSemana === "Sáb" && sabadoEhDSRNoDia)) {
      if (tempoTrabalhado > 0) {
        if (d.folgaCompensatoria) {
          // Teve folga compensatória na semana: vai para banco normal
          bancoCredito += tempoTrabalhado;
        } else {
          // Sem folga: 100% pago
          he100 += tempoTrabalhado;
          if (d.diaSemana === "Sáb" && sabadoEhDSRNoDia && !d.ehFeriado) {
            totalHE100Sabado += tempoTrabalhado;
          }
        }
      }
    }
    // CRITÉRIO: Sábado com até 2h para o Banco de Horas (1:1) e as demais para pagamento com 50% de acréscimo
    // "altere o critério de sábado e mantenha 2 horas para banco e as demais para pagamento com 50% de acrescimo"
    else if (d.diaSemana === "Sáb") {
      if (tempoTrabalhado > 0) {
        const limiteSabado = criterios.limiteSabadoBancoMinutos !== undefined ? criterios.limiteSabadoBancoMinutos : 120;
        const paraBanco = Math.min(tempoTrabalhado, limiteSabado);
        const excedenteHE50 = Math.max(0, tempoTrabalhado - limiteSabado);

        bancoCredito += paraBanco;
        he50 += excedenteHE50;
      }
    }
    // CRITÉRIO: Segunda a Sexta (Dias Úteis Normais)
    else {
      if (ehAbonoIntegral || (ehAtestadoParcialLegado && !(d.minutosAbono || 0))) {
        // Dia abonado integralmente (ou atestado parcial legado sem horas informadas): sem débito nem crédito
      } else if (ehAbonoHoras && (d.minutosAbono || 0) > 0) {
        // Horas abonadas específicas: compensam a jornada nominal até zerar o débito (sem gerar hora extra fictícia)
        const minAb = d.minutosAbono || 0;
        const tempoComAbono = Math.min(tempoTrabalhado + minAb, Math.max(tempoTrabalhado, jornadaNominal));
        const saldoDia = tempoComAbono - jornadaNominal;

        if (saldoDia > criterios.toleranciaMinutos) {
          const maxBanco = criterios.limiteDiarioBancoMinutos;
          const paraBanco = Math.min(saldoDia, maxBanco);
          const excedenteAcima2h = Math.max(0, saldoDia - maxBanco);
          bancoCredito += paraBanco;
          he50 += excedenteAcima2h;
        } else if (saldoDia < -criterios.toleranciaMinutos) {
          bancoDebito += Math.abs(saldoDia);
        }
      } else if (ehFalta) {
        // Falta integral: desconta a jornada do banco
        bancoDebito += jornadaNominal;
      } else {
        const saldoDia = tempoTrabalhado - jornadaNominal;

        if (saldoDia > criterios.toleranciaMinutos) {
          // Saldo Positivo (Horas Extras)
          // "Por dia, só podem fazer 2 horas que entram no banco de horas"
          // "Daí tudo que ultrapassar as 2 horas do banco deve também ser pago acrescido dos 50%"
          const maxBanco = criterios.limiteDiarioBancoMinutos; // 120 min
          const paraBanco = Math.min(saldoDia, maxBanco);
          const excedenteAcima2h = Math.max(0, saldoDia - maxBanco);

          bancoCredito += paraBanco;
          he50 += excedenteAcima2h;
        } else if (saldoDia < -criterios.toleranciaMinutos) {
          // Saldo Negativo (Atrasos / Saídas antecipadas)
          // "Nos horários nominais deles deve ser descontado as horas negativas em saldo de banco de horas"
          bancoDebito += Math.abs(saldoDia);
        }
      }
    }

    d.minutosBancoCredito = bancoCredito;
    d.minutosBancoDebito = bancoDebito;
    d.minutosHE50 = he50;
    d.minutosHE100 = he100;

    totalBancoCreditos += bancoCredito;
    totalBancoDebitos += bancoDebito;
    totalHE50 += he50;
    totalHE100 += he100;

    return d;
  });

  const saldoLiquidoMes = totalBancoCreditos - totalBancoDebitos;
  const saldoAnterior = dadosGerais.saldoAnteriorBancoMinutos || 0;
  const saldoAcumuladoFinal = saldoAnterior + saldoLiquidoMes;

  // Cálculos financeiros
  const salario = dadosGerais.salarioBase || 2200.0;
  const cargaHorariaMensal = 220; // padrão CLT
  const valorHora = salario / cargaHorariaMensal;

  const horasDecHE50 = minutosParaDecimal(totalHE50);
  const horasDecHE100 = minutosParaDecimal(totalHE100);
  const horasDecHE100Sabado = minutosParaDecimal(totalHE100Sabado);
  const horasDecNoturno = minutosParaDecimal(totalNoturno);

  const valorEstimadoHE50 = horasDecHE50 * (valorHora * 1.5);
  const valorEstimadoHE100 = horasDecHE100 * (valorHora * 2.0);
  const valorEstimadoHE100Sabado = horasDecHE100Sabado * (valorHora * 2.0);
  const valorEstimadoAdicNoturno = horasDecNoturno * (valorHora * (criterios.percentualAdicionalNoturno / 100));
  const valorTotalProventos = valorEstimadoHE50 + valorEstimadoHE100 + valorEstimadoAdicNoturno;

  return {
    colaboradorNome: dadosGerais.colaboradorNome,
    colaboradorCargo: dadosGerais.colaboradorCargo,
    colaboradorId: dadosGerais.colaboradorId,
    mesAno: dadosGerais.mesAno,
    diasTrabalhados,
    diasFalta,
    diasAtestado,
    diasAbonados,
    totalMinutosAbonados,
    diasFerias,
    totalHorasTrabalhadasMinutos: totalTrabalhadas,
    totalHorasNominaisMinutos: totalNominais,
    saldoAnteriorBancoMinutos: saldoAnterior,
    bancoCreditosMesMinutos: totalBancoCreditos,
    bancoDebitosMesMinutos: totalBancoDebitos,
    saldoLiquidoMesMinutos: saldoLiquidoMes,
    saldoAcumuladoFinalMinutos: saldoAcumuladoFinal,
    totalHE50Minutos: totalHE50,
    totalHE100Minutos: totalHE100,
    totalHE100SabadoMinutos: totalHE100Sabado,
    totalAdicionalNoturnoMinutos: totalNoturno,
    sabadoComoDSRAtivo: algumSabadoComoDSR,
    salarioBase: salario,
    valorHora: Math.round(valorHora * 100) / 100,
    valorEstimadoHE50: Math.round(valorEstimadoHE50 * 100) / 100,
    valorEstimadoHE100: Math.round(valorEstimadoHE100 * 100) / 100,
    valorEstimadoHE100Sabado: Math.round(valorEstimadoHE100Sabado * 100) / 100,
    valorEstimadoAdicNoturno: Math.round(valorEstimadoAdicNoturno * 100) / 100,
    valorTotalProventosExtras: Math.round(valorTotalProventos * 100) / 100,
    dias: diasApurados,
  };
}

// Gera template inicial de 30 ou 31 dias para um mês
export function gerarDiasMes(
  ano: number,
  mes: number,
  feriadosFixos: FeriadoFixo[] = FERIADOS_FIXOS_PADRAO,
  horarioPadrao?: HorarioTrabalhoColab
): BatidaDia[] {
  const totalDias = new Date(ano, mes, 0).getDate();
  const nomesDias: ("Dom" | "Seg" | "Ter" | "Qua" | "Qui" | "Sex" | "Sáb")[] = [
    "Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"
  ];

  const dias: BatidaDia[] = [];
  for (let dia = 1; dia <= totalDias; dia++) {
    const dataObj = new Date(ano, mes - 1, dia);
    const diaSemana = nomesDias[dataObj.getDay()];
    const ehDomingo = diaSemana === "Dom";
    const ehSabado = diaSemana === "Sáb";

    // Verifica se coincide com feriado fixo anual
    const feriado = feriadosFixos?.find((f) => f.dia === dia && f.mes === mes);
    const ehFeriado = Boolean(feriado);

    let ent1 = "";
    let sai1 = "";
    let ent2 = "";
    let sai2 = "";
    let obs = "Normal";

    if (ehFeriado) {
      obs = `Feriado: ${feriado?.descricao}`;
    } else if (horarioPadrao?.diferenciarPorDia && horarioPadrao.diasSemanaConfig?.[diaSemana]) {
      const cfg = horarioPadrao.diasSemanaConfig[diaSemana]!;
      if (!cfg.ativo) {
        obs = ehDomingo ? "DSR" : "Folga";
      } else {
        ent1 = cfg.entrada || "";
        sai1 = cfg.almocoSaida || "";
        ent2 = cfg.almocoRetorno || "";
        sai2 = cfg.saida || "";
        obs = ehSabado ? "Sábado trabalhado (Banco 1:1)" : "Normal";
      }
    } else if (ehDomingo) {
      obs = "DSR";
    } else if (ehSabado) {
      if (horarioPadrao?.sabadoAtivo) {
        ent1 = horarioPadrao.sabadoEntrada || "";
        sai2 = horarioPadrao.sabadoSaida || "";
        obs = "Sábado trabalhado (Banco 1:1)";
      } else {
        obs = "Folga";
      }
    } else if (horarioPadrao) {
      // Dia útil normal com horário padrão fornecido
      ent1 = horarioPadrao.entrada || "";
      sai1 = horarioPadrao.almocoSaida || "";
      ent2 = horarioPadrao.almocoRetorno || "";
      sai2 = horarioPadrao.saida || "";
    } else {
      // Dia útil normal sem horário padrão (folha em branco)
      obs = "Normal";
    }

    dias.push({
      dia,
      dataStr: `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}`,
      diaSemana,
      entrada1: ent1,
      saida1: sai1,
      entrada2: ent2,
      saida2: sai2,
      entrada3: "",
      saida3: "",
      observacao: obs,
      ehFeriado,
      folgaCompensatoria: false,
    });
  }

  return dias;
}

export type CampoBatidaChave = "entrada1" | "saida1" | "entrada2" | "saida2" | "entrada3" | "saida3";

export function mapearCampoParaTipoBatida(tipoBatida: string): CampoBatidaChave | null {
  const tipo = (tipoBatida || "").toLowerCase();
  if (tipo.includes("entrada 1") || tipo === "entrada1") return "entrada1";
  if (tipo.includes("almoço") && tipo.includes("saída")) return "saida1";
  if (tipo.includes("almoço") && tipo.includes("retorno")) return "entrada2";
  if (tipo.includes("noite") && tipo.includes("entrada")) return "entrada3";
  if (tipo.includes("noite") && tipo.includes("saída")) return "saida3";
  if (tipo.includes("saída") || tipo.includes("expediente")) return "saida2";
  return null;
}

export function normalizarHoraEntrada(valor: string): string | null {
  if (!valor || typeof valor !== "string") return null;
  const limpo = valor.trim();
  const match = limpo.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function normalizarDataParaDDMMYYYY(dataStr: string): string {
  if (!dataStr || typeof dataStr !== "string") return "";
  const limpo = dataStr.trim();
  if (limpo.includes("/")) {
    const p = limpo.split("/");
    if (p.length === 3) {
      return `${p[0].padStart(2, "0")}/${p[1].padStart(2, "0")}/${p[2]}`;
    }
  } else if (limpo.includes("-")) {
    const p = limpo.split("-");
    if (p.length === 3) {
      if (p[0].length === 4) {
        return `${p[2].padStart(2, "0")}/${p[1].padStart(2, "0")}/${p[0]}`;
      }
      return `${p[0].padStart(2, "0")}/${p[1].padStart(2, "0")}/${p[2]}`;
    }
  }
  return limpo;
}

export function parseDataParaUtcMs(dataStr: string): number | null {
  const norm = normalizarDataParaDDMMYYYY(dataStr || "");
  if (!norm) return null;
  const p = norm.split("/");
  if (p.length !== 3) return null;
  const dia = parseInt(p[0], 10);
  const mes = parseInt(p[1], 10);
  const ano = parseInt(p[2], 10);
  if (!dia || !mes || !ano || mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  return Date.UTC(ano, mes - 1, dia);
}

export function obterIntervaloFeriasMs(solicit: any): { inicioMs: number; fimMs: number } | null {
  if (!solicit) return null;
  const tipoLower = String(solicit.tipo || "").toLowerCase();
  if (!tipoLower.includes("férias") && !tipoLower.includes("ferias")) return null;
  const statusStr = String(solicit.status || "");
  if (statusStr !== "Aprovado" && statusStr !== "Abonado") return null;

  const inicioMs = parseDataParaUtcMs(solicit.dataOcorrencia || "");
  if (inicioMs === null) return null;

  let fimMs = solicit.dataFim ? parseDataParaUtcMs(solicit.dataFim) : null;
  if (fimMs === null) {
    const diasQtd = Math.max(1, Number(solicit.diasAfastamento) || 1);
    fimMs = inicioMs + (diasQtd - 1) * 86400000;
  }
  if (fimMs < inicioMs) fimMs = inicioMs;

  return { inicioMs, fimMs };
}

/**
 * Unifica e sincroniza batidas (punches) e solicitações (atestados / esquecimentos) em uma grade de dias.
 * Ordem de precedência:
 * 1) Batidas registradas no portal (ordenadas por timestamp)
 * 2) Solicitações aprovadas de Esquecimento de Ponto
 * 3) Ajustes manuais do DP/Admin (COMP_MANUAL_ / Ajuste Manual) — sempre prevalecem sobre batidas antigas e solicitações antigas
 * 4) Atestados médicos aprovados (abono integral)
 */
export function sincronizarBatidasComDias(
  dias: BatidaDia[],
  comprovantes: any[],
  solicitacoes: any[],
  colaboradorId: string,
  mes: number,
  ano: number
): BatidaDia[] {
  const novosDias = dias.map(d => ({ ...d }));

  const compsColabMes = comprovantes
    .filter((comp) => comp && comp.colaboradorId === colaboradorId)
    .map((comp) => {
      let dataCorrigida = comp.data;
      if (dataCorrigida === "03/09/2026" && comp.timestampIso?.startsWith("2026-11-03")) {
        dataCorrigida = "03/11/2026";
      }
      return { ...comp, dataNormalizada: normalizarDataParaDDMMYYYY(dataCorrigida || "") };
    })
    .filter((comp) => {
      const partes = comp.dataNormalizada.split("/");
      if (partes.length !== 3) return false;
      return parseInt(partes[1], 10) === mes && parseInt(partes[2], 10) === ano;
    })
    .sort((a, b) => String(a.timestampIso || "").localeCompare(String(b.timestampIso || "")));

  const ehManual = (comp: any) =>
    String(comp.id || "").startsWith("COMP_MANUAL_") ||
    String(comp.origem || "").toLowerCase().includes("manual");

  const aplicarComprovante = (comp: any) => {
    const partes = comp.dataNormalizada.split("/");
    const diaComp = parseInt(partes[0], 10);
    const idx = novosDias.findIndex((d) => d.dia === diaComp);
    if (idx === -1) return;
    const campo = mapearCampoParaTipoBatida(comp.tipoBatida);
    if (!campo) return;
    const horaLimpa = normalizarHoraEntrada(comp.hora || "") || String(comp.hora || "").slice(0, 5);
    if (horaLimpa) {
      novosDias[idx][campo] = horaLimpa;
    }
  };

  // 1. Batidas normais registradas no Portal
  compsColabMes.filter((c) => !ehManual(c)).forEach(aplicarComprovante);

  // 2. Solicitações aprovadas de Esquecimento de Ponto
  solicitacoes.forEach((atest) => {
    if (atest.colaboradorId !== colaboradorId) return;
    if (atest.status !== "Aprovado" && atest.status !== "Abonado") return;
    if (!atest.dataOcorrencia) return;

    const dataNorm = normalizarDataParaDDMMYYYY(atest.dataOcorrencia);
    const p = dataNorm.split("/");
    if (p.length !== 3) return;
    const diaIni = parseInt(p[0], 10);
    const mesAtest = parseInt(p[1], 10);
    const anoAtest = parseInt(p[2], 10);

    if (mesAtest !== mes || anoAtest !== ano) return;

    if (atest.tipo === "Esquecimento de Ponto" && atest.campoBatida && atest.horarioSugerido) {
      const idx = novosDias.findIndex((d) => d.dia === diaIni);
      if (idx !== -1) {
        const campo = atest.campoBatida as CampoBatidaChave;
        const horaNorm = normalizarHoraEntrada(atest.horarioSugerido) || String(atest.horarioSugerido).slice(0, 5);
        novosDias[idx][campo] = horaNorm;
        if (!novosDias[idx].observacao || novosDias[idx].observacao === "Normal" || novosDias[idx].observacao === "Folga" || novosDias[idx].observacao === "DSR") {
          novosDias[idx].observacao = "Ajuste Aprovado";
        }
      }
    }
  });

  // 3. Ajustes Manuais do DP/Admin (sempre prevalecem sobre batidas e solicitações anteriores)
  compsColabMes.filter(ehManual).forEach(aplicarComprovante);

  // 4. Atestados Médicos e Abonos de Dia/Horas aprovados (preserva motivo para exibir na folha)
  solicitacoes.forEach((atest) => {
    if (atest.colaboradorId !== colaboradorId) return;
    if (atest.status !== "Aprovado" && atest.status !== "Abonado") return;
    const tipoStr = String(atest.tipo || "");
    const tipoLower = tipoStr.toLowerCase();
    const ehRegAtestado = tipoLower.includes("atestado");
    const ehRegAbono = tipoLower.includes("abono");
    if (!atest.dataOcorrencia || (!ehRegAtestado && !ehRegAbono)) return;

    const dataNorm = normalizarDataParaDDMMYYYY(atest.dataOcorrencia);
    const p = dataNorm.split("/");
    if (p.length !== 3) return;
    const diaIni = parseInt(p[0], 10);
    const mesAtest = parseInt(p[1], 10);
    const anoAtest = parseInt(p[2], 10);

    if (mesAtest !== mes || anoAtest !== ano) return;

    const minsAbono = Math.max(0, Number(atest.minutosAbono) || 0);
    const ehParcial =
      tipoLower.includes("parcial") ||
      tipoLower.includes("hora") ||
      atest.tipoAtestado === "parcial" ||
      minsAbono > 0;

    const motivoRaw = String(atest.motivoAbono || atest.cid || "").trim();
    const descricaoFallback = String(atest.descricaoJustificativa || atest.descricao || "")
      .replace(/^(Atestado Médico|Abono(?:\s+de\s+(?:Dia|Horas))?)\s*:\s*/i, "")
      .trim();
    const motivoLimpo = motivoRaw || (
      descricaoFallback &&
      !descricaoFallback.toLowerCase().includes("lançado na folha visual") &&
      !descricaoFallback.toLowerCase().includes("lançado no espelho")
        ? descricaoFallback
        : ""
    );

    const qtdDias = ehParcial ? 1 : Math.max(1, Number(atest.diasAfastamento) || 1);
    for (let i = 0; i < qtdDias; i++) {
      const diaAlvo = diaIni + i;
      const idx = novosDias.findIndex((d) => d.dia === diaAlvo);
      if (idx !== -1) {
        if (ehParcial) {
          novosDias[idx].tipoAbono = "horas";
          if (minsAbono > 0) {
            novosDias[idx].minutosAbono = (novosDias[idx].minutosAbono || 0) + minsAbono;
          }
          if (motivoLimpo) {
            novosDias[idx].motivoAbono = novosDias[idx].motivoAbono
              ? `${novosDias[idx].motivoAbono}; ${motivoLimpo}`
              : motivoLimpo;
          }
          const minsTotaisDia = novosDias[idx].minutosAbono || minsAbono;
          const prefixo = ehRegAbono
            ? minsTotaisDia > 0
              ? `Abono (${minutosParaHora(minsTotaisDia)})`
              : "Horas Abonadas"
            : minsTotaisDia > 0
            ? `Atestado Parcial (${minutosParaHora(minsTotaisDia)})`
            : "Atestado Parcial / Consulta (Abonado)";
          novosDias[idx].observacao = novosDias[idx].motivoAbono
            ? `${prefixo}: ${novosDias[idx].motivoAbono}`
            : prefixo;
        } else {
          novosDias[idx].tipoAbono = "integral";
          novosDias[idx].motivoAbono = motivoLimpo || undefined;
          novosDias[idx].observacao = ehRegAbono
            ? motivoLimpo
              ? `Abono: ${motivoLimpo}`
              : "Dia Abonado"
            : motivoLimpo
            ? `Atestado Médico: ${motivoLimpo}`
            : "Atestado Médico (Dia Integral Abonado)";
          novosDias[idx].entrada1 = "";
          novosDias[idx].saida1 = "";
          novosDias[idx].entrada2 = "";
          novosDias[idx].saida2 = "";
          novosDias[idx].entrada3 = "";
          novosDias[idx].saida3 = "";
        }
      }
    }
  });

  // 5. Férias Programadas aprovadas (período multi-dia / multi-mês não computado na folha)
  solicitacoes.forEach((ferias) => {
    if (ferias.colaboradorId !== colaboradorId) return;
    const intervalo = obterIntervaloFeriasMs(ferias);
    if (!intervalo) return;

    const motivoRaw = String(ferias.descricaoJustificativa || ferias.descricao || "").trim();
    const labelFerias =
      motivoRaw && !motivoRaw.toLowerCase().includes("férias") && !motivoRaw.toLowerCase().includes("ferias")
        ? `Férias — ${motivoRaw}`
        : motivoRaw || "Férias Programadas";

    novosDias.forEach((d, idx) => {
      const diaMs = Date.UTC(ano, mes - 1, d.dia);
      if (diaMs >= intervalo.inicioMs && diaMs <= intervalo.fimMs) {
        novosDias[idx].observacao = labelFerias;
        novosDias[idx].entrada1 = "";
        novosDias[idx].saida1 = "";
        novosDias[idx].entrada2 = "";
        novosDias[idx].saida2 = "";
        novosDias[idx].entrada3 = "";
        novosDias[idx].saida3 = "";
      }
    });
  });

  return novosDias;
}

export interface BancoFechamentoRegistroCalculo {
  saldoAnteriorMinutos: number;
  bancoCreditosMinutos: number;
  bancoDebitosMinutos: number;
  saldoLiquidoMesMinutos: number;
  saldoAtualizadoMinutos: number;
  aplicadoEm: string;
}

export interface ColaboradorCalculoSaldo {
  id: string;
  nome: string;
  cargo: string;
  salarioBase?: number;
  saldoAnteriorBancoMinutos: number;
  dataInicioSaldo?: string;
  escalaId?: string;
  horarioTrabalho?: HorarioTrabalhoColab;
  historicoEscalas?: VigenciaEscalaColab[];
  historicoBancoFechamentos?: Record<string, BancoFechamentoRegistroCalculo>;
}

function parseMesAnoParaIndice(mesAnoStr: string): number | null {
  if (!mesAnoStr || typeof mesAnoStr !== "string") return null;
  const partes = mesAnoStr.trim().split("/");
  let mes = 0;
  let ano = 0;
  if (partes.length === 2) {
    mes = parseInt(partes[0], 10);
    ano = parseInt(partes[1], 10);
  } else if (partes.length === 3) {
    mes = parseInt(partes[1], 10);
    ano = parseInt(partes[2], 10);
  }
  if (!mes || !ano || mes < 1 || mes > 12 || ano < 2000) return null;
  return ano * 12 + (mes - 1);
}

function indiceParaMesAno(idx: number): { mes: number; ano: number; mesAno: string } {
  const ano = Math.floor(idx / 12);
  const mes = (idx % 12) + 1;
  return {
    mes,
    ano,
    mesAno: `${String(mes).padStart(2, "0")}/${ano}`,
  };
}

export function mesTemAtividadeParaColaborador(
  colaboradorId: string,
  mes: number,
  ano: number,
  comprovantes: any[],
  solicitacoes: any[]
): boolean {
  const temComp = comprovantes.some((comp) => {
    if (!comp || comp.colaboradorId !== colaboradorId) return false;
    let dataCorrigida = comp.data;
    if (dataCorrigida === "03/09/2026" && comp.timestampIso?.startsWith("2026-11-03")) {
      dataCorrigida = "03/11/2026";
    }
    const norm = normalizarDataParaDDMMYYYY(dataCorrigida || "");
    const p = norm.split("/");
    if (p.length !== 3) return false;
    return parseInt(p[1], 10) === mes && parseInt(p[2], 10) === ano;
  });

  if (temComp) return true;

  return solicitacoes.some((s) => {
    if (!s || s.colaboradorId !== colaboradorId) return false;
    if (s.status !== "Aprovado" && s.status !== "Abonado") return false;
    const intervaloFerias = obterIntervaloFeriasMs(s);
    if (intervaloFerias) {
      const inicioMesMs = Date.UTC(ano, mes - 1, 1);
      const fimMesMs = Date.UTC(ano, mes, 0);
      return intervaloFerias.inicioMs <= fimMesMs && intervaloFerias.fimMs >= inicioMesMs;
    }
    if (!s.dataOcorrencia) return false;
    const norm = normalizarDataParaDDMMYYYY(s.dataOcorrencia);
    const p = norm.split("/");
    if (p.length !== 3) return false;
    return parseInt(p[1], 10) === mes && parseInt(p[2], 10) === ano;
  });
}

/**
 * Calcula automaticamente o saldo anterior do Banco de Horas para `mesAnoAlvo`,
 * acumulando mês a mês a partir da data base (`dataInicioSaldo`) todos os meses
 * intermediários ainda não consolidados no perfil do colaborador.
 */
export function calcularSaldoAnteriorAutomaticoParaMes(params: {
  colaborador: ColaboradorCalculoSaldo;
  mesAnoAlvo: string;
  criterios: CriteriosApuracao;
  comprovantes: any[];
  solicitacoes: any[];
  horarioNominal?: HorarioTrabalhoColab;
  escalasCatalogo?: EscalaCatalogoBasica[];
  fechamentosSalvos?: Array<{ fechamento: ResumoMensalFechamento }>;
}): number {
  const {
    colaborador,
    mesAnoAlvo,
    criterios,
    comprovantes,
    solicitacoes,
    horarioNominal,
    escalasCatalogo,
    fechamentosSalvos,
  } = params;

  const registroMesAlvo = colaborador.historicoBancoFechamentos?.[mesAnoAlvo];
  if (registroMesAlvo) {
    return registroMesAlvo.saldoAnteriorMinutos;
  }

  const alvoIdx = parseMesAnoParaIndice(mesAnoAlvo);
  const baseIdxRaw = parseMesAnoParaIndice(colaborador.dataInicioSaldo || "01/09/2026");

  if (alvoIdx === null || baseIdxRaw === null) {
    return colaborador.saldoAnteriorBancoMinutos || 0;
  }

  if (alvoIdx === baseIdxRaw) {
    return colaborador.saldoAnteriorBancoMinutos || 0;
  }

  if (alvoIdx < baseIdxRaw) {
    // Se já houve fechamentos posteriores que avançaram dataInicioSaldo, evita puxar saldo futuro
    const historicoKeys = Object.keys(colaborador.historicoBancoFechamentos || {});
    if (historicoKeys.length > 0) {
      const indicesOrdenados = historicoKeys
        .map((k) => ({ key: k, idx: parseMesAnoParaIndice(k) }))
        .filter((x): x is { key: string; idx: number } => x.idx !== null)
        .sort((a, b) => a.idx - b.idx);
      if (indicesOrdenados.length > 0 && alvoIdx < indicesOrdenados[0].idx) {
        return 0;
      }
    }
    return colaborador.saldoAnteriorBancoMinutos || 0;
  }

  // alvoIdx > baseIdxRaw: encadeia mês a mês desde baseIdxRaw até alvoIdx - 1
  let saldoCorrente = colaborador.saldoAnteriorBancoMinutos || 0;
  const maxIteracoes = 36;
  const inicioLoop = Math.max(baseIdxRaw, alvoIdx - maxIteracoes);

  for (let idx = inicioLoop; idx < alvoIdx; idx++) {
    const { mes, ano, mesAno } = indiceParaMesAno(idx);

    // Se este mês intermediário já foi aplicado em historicoBancoFechamentos, não soma em duplicidade
    if (colaborador.historicoBancoFechamentos?.[mesAno]) {
      continue;
    }

    const temAtividade = mesTemAtividadeParaColaborador(
      colaborador.id,
      mes,
      ano,
      comprovantes,
      solicitacoes
    );

    const fechSalvo = fechamentosSalvos?.find(
      (f) =>
        f?.fechamento &&
        f.fechamento.mesAno === mesAno &&
        (f.fechamento.colaboradorId === colaborador.id ||
          f.fechamento.colaboradorNome === colaborador.nome)
    );

    if (!temAtividade && !fechSalvo) {
      continue;
    }

    const diasMes = temAtividade
      ? sincronizarBatidasComDias(
          gerarDiasMes(ano, mes, criterios.feriadosFixos),
          comprovantes,
          solicitacoes,
          colaborador.id,
          mes,
          ano
        )
      : fechSalvo!.fechamento.dias;

    const resumoMes = calcularFechamentoMensal(diasMes, criterios, {
      colaboradorNome: colaborador.nome,
      colaboradorCargo: colaborador.cargo,
      colaboradorId: colaborador.id,
      mesAno,
      salarioBase: colaborador.salarioBase,
      saldoAnteriorBancoMinutos: saldoCorrente,
      horarioNominal: horarioNominal || colaborador.horarioTrabalho,
      escalaIdPadrao: colaborador.escalaId,
      historicoEscalas: colaborador.historicoEscalas,
      escalasCatalogo,
    });

    saldoCorrente = resumoMes.saldoAcumuladoFinalMinutos;
  }

  return saldoCorrente;
}

