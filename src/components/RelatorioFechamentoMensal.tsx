import React, { useMemo, useState } from "react";
import { jsPDF } from "jspdf";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileDown,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import {
  CriteriosApuracao,
  EscalaCatalogoBasica,
  HorarioTrabalhoColab,
  ResumoMensalFechamento,
  VigenciaEscalaColab,
  calcularFechamentoMensal,
  calcularSaldoAnteriorAutomaticoParaMes,
  gerarDiasMes,
  minutosParaHora,
  minutosParaTextoExtenso,
  obterResumoEscalasNoMes,
  sincronizarBatidasComDias,
} from "../lib/calculosPonto";

export interface BancoFechamentoRegistro {
  saldoAnteriorMinutos: number;
  bancoCreditosMinutos: number;
  bancoDebitosMinutos: number;
  saldoLiquidoMesMinutos: number;
  saldoAtualizadoMinutos: number;
  aplicadoEm: string;
}

export interface ColaboradorRelatorio {
  id: string;
  nome: string;
  cargo: string;
  departamento: string;
  salarioBase: number;
  saldoAnteriorBancoMinutos: number;
  dataInicioSaldo?: string;
  observacaoSaldo?: string;
  escalaId?: string;
  horarioTrabalho: HorarioTrabalhoColab;
  historicoEscalas?: VigenciaEscalaColab[];
  historicoBancoFechamentos?: Record<string, BancoFechamentoRegistro>;
}

export interface ItemAtualizacaoBanco {
  colaboradorId: string;
  colaboradorNome: string;
  fechamento: ResumoMensalFechamento;
  saldoAnteriorBase: number;
  novoSaldoColabMinutos: number;
  jaAplicadoAntes: boolean;
}

interface LinhaRelatorio {
  colaborador: ColaboradorRelatorio;
  nomeEscala: string;
  fechamento: ResumoMensalFechamento;
  saldoAnteriorBase: number;
  registroBanco?: BancoFechamentoRegistro;
  statusBanco: "atualizado" | "divergente" | "pendente";
  novoSaldoColabCalculado: number;
}

interface RelatorioFechamentoMensalProps {
  colaboradores: ColaboradorRelatorio[];
  comprovantes: any[];
  solicitacoes: any[];
  criterios: CriteriosApuracao;
  escalasCatalogo?: EscalaCatalogoBasica[];
  fechamentosSalvos?: Array<{ fechamento: ResumoMensalFechamento }>;
  mesesOpcoes: { valor: string; rotulo: string }[];
  mesInicial: string;
  resolverHorarioColab: (colab: ColaboradorRelatorio) => {
    nomeEscala: string;
    horario: HorarioTrabalhoColab;
  };
  onAbrirEspelho: (colaboradorId: string, mesAno: string) => void;
  onAplicarAtualizacaoBanco: (
    mesAno: string,
    itens: ItemAtualizacaoBanco[]
  ) => Promise<void>;
  onNotificar?: (tipo: "sucesso" | "erro" | "aviso", titulo: string, msg: string) => void;
}

function deslocarMesAno(mesAno: string, delta: number): string {
  const [mStr, aStr] = mesAno.includes("/") ? mesAno.split("/") : ["11", "2026"];
  let mes = parseInt(mStr, 10) || 1;
  let ano = parseInt(aStr, 10) || 2026;
  mes += delta;
  while (mes < 1) {
    mes += 12;
    ano -= 1;
  }
  while (mes > 12) {
    mes -= 12;
    ano += 1;
  }
  return `${String(mes).padStart(2, "0")}/${ano}`;
}

function formatarMoedaBRL(valor: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(valor) ? valor : 0);
}

export const RelatorioFechamentoMensal: React.FC<RelatorioFechamentoMensalProps> = ({
  colaboradores,
  comprovantes,
  solicitacoes,
  criterios,
  escalasCatalogo,
  fechamentosSalvos,
  mesesOpcoes,
  mesInicial,
  resolverHorarioColab,
  onAbrirEspelho,
  onAplicarAtualizacaoBanco,
  onNotificar,
}) => {
  const [mesSelecionado, setMesSelecionado] = useState<string>(mesInicial);
  const [busca, setBusca] = useState<string>("");
  const [deptoFiltro, setDeptoFiltro] = useState<string>("todos");
  const [statusFiltro, setStatusFiltro] = useState<"todos" | "pendente" | "atualizado" | "divergente">("todos");
  const [selecionadosIds, setSelecionadosIds] = useState<string[]>([]);
  const [confirmacaoItens, setConfirmacaoItens] = useState<ItemAtualizacaoBanco[] | null>(null);
  const [estaAplicando, setEstaAplicando] = useState<boolean>(false);

  const opcoesMesComAtual = useMemo(() => {
    const existe = mesesOpcoes.some((m) => m.valor === mesSelecionado);
    if (existe) return mesesOpcoes;
    return [{ valor: mesSelecionado, rotulo: mesSelecionado }, ...mesesOpcoes];
  }, [mesesOpcoes, mesSelecionado]);

  const departamentosDisponiveis = useMemo(() => {
    const set = new Set<string>();
    colaboradores.forEach((c) => {
      if (c.departamento) set.add(c.departamento);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [colaboradores]);

  const linhasCalculadas: LinhaRelatorio[] = useMemo(() => {
    const [mStr, aStr] = mesSelecionado.split("/");
    const mesNum = parseInt(mStr, 10) || new Date().getMonth() + 1;
    const anoNum = parseInt(aStr, 10) || new Date().getFullYear();

    const baseDias = gerarDiasMes(anoNum, mesNum, criterios.feriadosFixos);

    return colaboradores
      .map((colab) => {
        const diasSincronizados = sincronizarBatidasComDias(
          baseDias,
          comprovantes,
          solicitacoes,
          colab.id,
          mesNum,
          anoNum
        );

        const { nomeEscala: nomeEscalaPadrao, horario } = resolverHorarioColab(colab);
        const escalasNoMes = obterResumoEscalasNoMes({
          mes: mesNum,
          ano: anoNum,
          horarioPadrao: horario,
          escalaIdPadrao: colab.escalaId,
          historicoEscalas: colab.historicoEscalas,
          escalasCatalogo,
        });
        const nomeEscala =
          escalasNoMes.length > 1
            ? escalasNoMes
                .map((escItem, idx) =>
                  idx === 0
                    ? escItem.nomeEscala
                    : `${escItem.nomeEscala} (a partir dia ${String(escItem.diaInicioNoMes || 1).padStart(2, "0")})`
                )
                .join(" → ")
            : escalasNoMes[0]?.nomeEscala || nomeEscalaPadrao;

        const registroBanco = colab.historicoBancoFechamentos?.[mesSelecionado];
        const saldoAnteriorBase = calcularSaldoAnteriorAutomaticoParaMes({
          colaborador: colab,
          mesAnoAlvo: mesSelecionado,
          criterios,
          comprovantes,
          solicitacoes,
          horarioNominal: horario,
          escalasCatalogo,
          fechamentosSalvos,
        });

        const fechamento = calcularFechamentoMensal(diasSincronizados, criterios, {
          colaboradorNome: colab.nome,
          colaboradorCargo: colab.cargo,
          colaboradorId: colab.id,
          mesAno: mesSelecionado,
          salarioBase: colab.salarioBase,
          saldoAnteriorBancoMinutos: saldoAnteriorBase,
          horarioNominal: horario,
          escalaIdPadrao: colab.escalaId,
          historicoEscalas: colab.historicoEscalas,
          escalasCatalogo,
        });

        let statusBanco: "atualizado" | "divergente" | "pendente" = "pendente";
        let novoSaldoColabCalculado = fechamento.saldoAcumuladoFinalMinutos;

        if (registroBanco) {
          const diferenca = fechamento.saldoAcumuladoFinalMinutos - registroBanco.saldoAtualizadoMinutos;
          statusBanco = diferenca === 0 ? "atualizado" : "divergente";
          novoSaldoColabCalculado = (colab.saldoAnteriorBancoMinutos || 0) + diferenca;
        }

        return {
          colaborador: colab,
          nomeEscala,
          fechamento,
          saldoAnteriorBase,
          registroBanco,
          statusBanco,
          novoSaldoColabCalculado,
        };
      })
      .sort((a, b) => a.colaborador.nome.localeCompare(b.colaborador.nome));
  }, [colaboradores, comprovantes, solicitacoes, criterios, escalasCatalogo, fechamentosSalvos, mesSelecionado, resolverHorarioColab]);

  const linhasFiltradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return linhasCalculadas.filter((linha) => {
      if (deptoFiltro !== "todos" && linha.colaborador.departamento !== deptoFiltro) {
        return false;
      }
      if (statusFiltro !== "todos" && linha.statusBanco !== statusFiltro) {
        return false;
      }
      if (q) {
        const bateNome = linha.colaborador.nome.toLowerCase().includes(q);
        const bateCargo = linha.colaborador.cargo.toLowerCase().includes(q);
        const bateDepto = (linha.colaborador.departamento || "").toLowerCase().includes(q);
        if (!bateNome && !bateCargo && !bateDepto) return false;
      }
      return true;
    });
  }, [linhasCalculadas, busca, deptoFiltro, statusFiltro]);

  const totais = useMemo(() => {
    return linhasFiltradas.reduce(
      (acc, l) => {
        const f = l.fechamento;
        acc.diasTrabalhados += f.diasTrabalhados;
        acc.diasFalta += f.diasFalta;
        acc.diasAtestado += f.diasAtestado;
        acc.diasAbonados += f.diasAbonados || 0;
        acc.minutosAbonados += f.totalMinutosAbonados || 0;
        acc.trabalhadasMin += f.totalHorasTrabalhadasMinutos;
        acc.nominaisMin += f.totalHorasNominaisMinutos;
        acc.bancoAnteriorMin += l.saldoAnteriorBase;
        acc.bancoCreditosMin += f.bancoCreditosMesMinutos;
        acc.bancoDebitosMin += f.bancoDebitosMesMinutos;
        acc.bancoLiquidoMesMin += f.saldoLiquidoMesMinutos;
        acc.bancoFinalMin += f.saldoAcumuladoFinalMinutos;
        acc.he50Min += f.totalHE50Minutos;
        acc.he100Min += f.totalHE100Minutos;
        acc.he100SabadoMin += f.totalHE100SabadoMinutos || 0;
        acc.noturnoMin += f.totalAdicionalNoturnoMinutos;
        acc.valorHE50 += f.valorEstimadoHE50 || 0;
        acc.valorHE100 += f.valorEstimadoHE100 || 0;
        acc.valorHE100Sabado += f.valorEstimadoHE100Sabado || 0;
        acc.valorNoturno += f.valorEstimadoAdicNoturno || 0;
        acc.valorTotalExtras += f.valorTotalProventosExtras || 0;
        if (f.sabadoComoDSRAtivo) acc.qtdSabadoDSR += 1;
        if (l.statusBanco === "atualizado") acc.qtdAtualizados += 1;
        else if (l.statusBanco === "divergente") acc.qtdDivergentes += 1;
        else acc.qtdPendentes += 1;
        return acc;
      },
      {
        diasTrabalhados: 0,
        diasFalta: 0,
        diasAtestado: 0,
        diasAbonados: 0,
        minutosAbonados: 0,
        trabalhadasMin: 0,
        nominaisMin: 0,
        bancoAnteriorMin: 0,
        bancoCreditosMin: 0,
        bancoDebitosMin: 0,
        bancoLiquidoMesMin: 0,
        bancoFinalMin: 0,
        he50Min: 0,
        he100Min: 0,
        he100SabadoMin: 0,
        noturnoMin: 0,
        valorHE50: 0,
        valorHE100: 0,
        valorHE100Sabado: 0,
        valorNoturno: 0,
        valorTotalExtras: 0,
        qtdSabadoDSR: 0,
        qtdAtualizados: 0,
        qtdDivergentes: 0,
        qtdPendentes: 0,
      }
    );
  }, [linhasFiltradas]);

  const linhasElegiveisEmLote = useMemo(() => {
    if (selecionadosIds.length > 0) {
      return linhasFiltradas.filter((l) => selecionadosIds.includes(l.colaborador.id));
    }
    return linhasFiltradas.filter((l) => l.statusBanco !== "atualizado");
  }, [linhasFiltradas, selecionadosIds]);

  const todosFiltradosSelecionados =
    linhasFiltradas.length > 0 &&
    linhasFiltradas.every((l) => selecionadosIds.includes(l.colaborador.id));

  const handleToggleTodos = () => {
    if (todosFiltradosSelecionados) {
      setSelecionadosIds([]);
    } else {
      setSelecionadosIds(linhasFiltradas.map((l) => l.colaborador.id));
    }
  };

  const handleToggleLinha = (id: string) => {
    setSelecionadosIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const abrirConfirmacaoParaLinhas = (linhasAlvo: LinhaRelatorio[]) => {
    if (linhasAlvo.length === 0) {
      onNotificar?.(
        "aviso",
        "Nada para Atualizar",
        "Todos os colaboradores filtrados já estão com o Banco de Horas atualizado para esta competência."
      );
      return;
    }

    const itens: ItemAtualizacaoBanco[] = linhasAlvo.map((l) => ({
      colaboradorId: l.colaborador.id,
      colaboradorNome: l.colaborador.nome,
      fechamento: l.fechamento,
      saldoAnteriorBase: l.saldoAnteriorBase,
      novoSaldoColabMinutos: l.novoSaldoColabCalculado,
      jaAplicadoAntes: Boolean(l.registroBanco),
    }));
    setConfirmacaoItens(itens);
  };

  const handleConfirmarAplicacao = async () => {
    if (!confirmacaoItens || confirmacaoItens.length === 0) return;
    setEstaAplicando(true);
    try {
      await onAplicarAtualizacaoBanco(mesSelecionado, confirmacaoItens);
      setConfirmacaoItens(null);
      setSelecionadosIds([]);
    } finally {
      setEstaAplicando(false);
    }
  };

  const handleExportarRelatorioPDF = () => {
    if (linhasFiltradas.length === 0) return;

    const doc = new jsPDF("l", "mm", "a4");
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Cabeçalho institucional A&C
    doc.setFillColor(10, 28, 46);
    doc.rect(0, 0, pageWidth, 24, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text("A&C SAÚDE E SEGURANÇA DO TRABALHO", 12, 10);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text("RELATÓRIO CONSOLIDADO DE FECHAMENTO MENSAL & ATUALIZAÇÃO DE BANCO DE HORAS", 12, 17);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(`Competência: ${mesSelecionado}`, pageWidth - 12, 10, { align: "right" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(`Emissão: ${new Date().toLocaleString("pt-BR")}`, pageWidth - 12, 17, { align: "right" });

    // Resumo Geral (4 caixas)
    const boxY = 29;
    const boxW = 65;
    const gap = 4.5;
    const caixas = [
      {
        titulo: "COLABORADORES",
        valor: `${linhasFiltradas.length} (${totais.qtdAtualizados} atualiz.)`,
        cor: [15, 23, 42] as [number, number, number],
      },
      {
        titulo: "HORAS TRABALHADAS / PREVISTAS",
        valor: `${minutosParaHora(totais.trabalhadasMin)} / ${minutosParaHora(totais.nominaisMin)}`,
        cor: [2, 132, 199] as [number, number, number],
      },
      {
        titulo: "SALDO GERADO NO MÊS (BANCO)",
        valor: minutosParaHora(totais.bancoLiquidoMesMin, true),
        cor: (totais.bancoLiquidoMesMin >= 0 ? [16, 185, 129] : [225, 29, 72]) as [number, number, number],
      },
      {
        titulo: "IMPACTO FINANCEIRO EXTRAS (EST.)",
        valor: `${formatarMoedaBRL(totais.valorTotalExtras)}  (100%: ${formatarMoedaBRL(totais.valorHE100)})`,
        cor: [180, 83, 9] as [number, number, number],
      },
    ];

    caixas.forEach((cx, i) => {
      const x = 12 + i * (boxW + gap);
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(x, boxY, boxW, 14, 1.5, 1.5, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.8);
      doc.setTextColor(71, 85, 105);
      doc.text(cx.titulo, x + 3, boxY + 4.8);
      doc.setFontSize(9);
      doc.setTextColor(cx.cor[0], cx.cor[1], cx.cor[2]);
      doc.text(cx.valor, x + 3, boxY + 10.8);
    });

    // Cabeçalho da Tabela
    let y = 50;
    const desenharCabecalhoTabela = (yPos: number) => {
      doc.setFillColor(226, 232, 240);
      doc.rect(12, yPos - 4.2, pageWidth - 24, 6.2, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.8);
      doc.setTextColor(15, 23, 42);
      doc.text("Colaborador", 14, yPos);
      doc.text("Depto", 68, yPos);
      doc.text("Dias", 93, yPos);
      doc.text("H. Trab", 107, yPos);
      doc.text("H. Prev", 123, yPos);
      doc.text("B. Ant.", 139, yPos);
      doc.text("+Créd.", 156, yPos);
      doc.text("-Déb.", 172, yPos);
      doc.text("Mês Líq.", 187, yPos);
      doc.text("B. Atual.", 205, yPos);
      doc.text("HE 50%", 223, yPos);
      doc.text("HE 100%", 238, yPos);
      doc.text("Noturno", 254, yPos);
      doc.text("Status", 272, yPos);
    };

    desenharCabecalhoTabela(y);
    y += 5.5;

    linhasFiltradas.forEach((l, idx) => {
      if (y > pageHeight - 28) {
        doc.addPage();
        y = 16;
        desenharCabecalhoTabela(y);
        y += 5.5;
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(12, y - 3.6, pageWidth - 24, 5.4, "F");
      }

      const f = l.fechamento;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.8);
      doc.setTextColor(15, 23, 42);
      doc.text(l.colaborador.nome.slice(0, 28), 14, y);

      doc.setFont("helvetica", "normal");
      doc.setTextColor(51, 65, 85);
      doc.text((l.colaborador.departamento || "Geral").slice(0, 14), 68, y);
      doc.text(`${f.diasTrabalhados}d/${f.diasFalta}f`, 93, y);
      doc.text(minutosParaHora(f.totalHorasTrabalhadasMinutos), 107, y);
      doc.text(minutosParaHora(f.totalHorasNominaisMinutos), 123, y);
      doc.text(minutosParaHora(l.saldoAnteriorBase, true), 139, y);
      doc.text(`+${minutosParaHora(f.bancoCreditosMesMinutos)}`, 156, y);
      doc.text(`-${minutosParaHora(f.bancoDebitosMesMinutos)}`, 172, y);

      if (f.saldoLiquidoMesMinutos >= 0) doc.setTextColor(16, 185, 129);
      else doc.setTextColor(225, 29, 72);
      doc.setFont("helvetica", "bold");
      doc.text(minutosParaHora(f.saldoLiquidoMesMinutos, true), 187, y);

      if (f.saldoAcumuladoFinalMinutos >= 0) doc.setTextColor(2, 132, 199);
      else doc.setTextColor(225, 29, 72);
      doc.text(minutosParaHora(f.saldoAcumuladoFinalMinutos, true), 205, y);

      doc.setFont("helvetica", "normal");
      doc.setTextColor(51, 65, 85);
      doc.text(f.totalHE50Minutos ? minutosParaHora(f.totalHE50Minutos) : "-", 223, y);
      doc.text(f.totalHE100Minutos ? minutosParaHora(f.totalHE100Minutos) : "-", 238, y);
      doc.text(f.totalAdicionalNoturnoMinutos ? minutosParaHora(f.totalAdicionalNoturnoMinutos) : "-", 254, y);

      const statusLabel =
        l.statusBanco === "atualizado"
          ? "Atualizado"
          : l.statusBanco === "divergente"
          ? "Divergente"
          : "Pendente";
      doc.text(statusLabel, 272, y);

      y += 5.4;
    });

    // Linha de Totais
    if (y > pageHeight - 26) {
      doc.addPage();
      y = 18;
    }
    doc.setFillColor(226, 232, 240);
    doc.rect(12, y - 3.6, pageWidth - 24, 6.2, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text(`TOTAIS (${linhasFiltradas.length} colaboradores)`, 14, y);
    doc.text(`${totais.diasTrabalhados}d/${totais.diasFalta}f`, 93, y);
    doc.text(minutosParaHora(totais.trabalhadasMin), 107, y);
    doc.text(minutosParaHora(totais.nominaisMin), 123, y);
    doc.text(minutosParaHora(totais.bancoAnteriorMin, true), 139, y);
    doc.text(`+${minutosParaHora(totais.bancoCreditosMin)}`, 156, y);
    doc.text(`-${minutosParaHora(totais.bancoDebitosMin)}`, 172, y);
    doc.text(minutosParaHora(totais.bancoLiquidoMesMin, true), 187, y);
    doc.text(minutosParaHora(totais.bancoFinalMin, true), 205, y);
    doc.text(minutosParaHora(totais.he50Min), 223, y);
    doc.text(minutosParaHora(totais.he100Min), 238, y);
    doc.text(minutosParaHora(totais.noturnoMin), 254, y);
    y += 6.5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Estimativa Financeira (Folha): HE 50% ${formatarMoedaBRL(totais.valorHE50)}  |  HE 100% ${formatarMoedaBRL(totais.valorHE100)} (Sáb. DSR 5x2: ${minutosParaHora(totais.he100SabadoMin)} / ${formatarMoedaBRL(totais.valorHE100Sabado)})  |  Noturno ${formatarMoedaBRL(totais.valorNoturno)}  |  Total Extras: ${formatarMoedaBRL(totais.valorTotalExtras)}`,
      14,
      y
    );

    // Rodapé de conferência
    y += 14;
    if (y > pageHeight - 14) {
      doc.addPage();
      y = 24;
    }
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    doc.line(20, y, 105, y);
    doc.line(185, y, 275, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text("Departamento Pessoal / RH - A&C Saúde", 32, y + 4.5);
    doc.text("Diretoria / Aprovação de Fechamento", 202, y + 4.5);

    doc.save(`relatorio_fechamento_mensal_${mesSelecionado.replace("/", "-")}.pdf`);
    onNotificar?.(
      "sucesso",
      "Relatório PDF Gerado!",
      `Relatório consolidado de ${mesSelecionado} baixado com sucesso.`
    );
  };

  const handleExportarRelatorioCSV = () => {
    if (linhasFiltradas.length === 0) return;

    const cabecalho = [
      "Competencia",
      "Colaborador",
      "Cargo",
      "Departamento",
      "Escala",
      "Sabado_DSR_5x2",
      "Dias_Trabalhados",
      "Dias_Falta",
      "Dias_Atestado",
      "Dias_Abonados",
      "Horas_Abonadas",
      "Horas_Trabalhadas",
      "Horas_Previstas",
      "Banco_Anterior",
      "Banco_Creditos_Mes",
      "Banco_Debitos_Mes",
      "Banco_Saldo_Gerado_Mes",
      "Banco_Saldo_Atualizado",
      "HE_50",
      "HE_100",
      "HE_100_Sabado_DSR",
      "Adicional_Noturno",
      "Valor_Estimado_HE_50",
      "Valor_Estimado_HE_100",
      "Valor_Estimado_HE_100_Sabado_DSR",
      "Valor_Estimado_Adic_Noturno",
      "Total_Proventos_Extras",
      "Status_Banco",
    ].join(";");

    const fmtNumCSV = (v: number) => (Number.isFinite(v) ? v.toFixed(2).replace(".", ",") : "0,00");

    const linhas = linhasFiltradas.map((l) => {
      const f = l.fechamento;
      const statusLabel =
        l.statusBanco === "atualizado"
          ? "Atualizado"
          : l.statusBanco === "divergente"
          ? "Divergente"
          : "Pendente";
      return [
        mesSelecionado,
        `"${l.colaborador.nome.replace(/"/g, '""')}"`,
        `"${l.colaborador.cargo.replace(/"/g, '""')}"`,
        `"${(l.colaborador.departamento || "Geral").replace(/"/g, '""')}"`,
        `"${l.nomeEscala.replace(/"/g, '""')}"`,
        f.sabadoComoDSRAtivo ? "Sim" : "Nao",
        f.diasTrabalhados,
        f.diasFalta,
        f.diasAtestado,
        f.diasAbonados || 0,
        minutosParaHora(f.totalMinutosAbonados || 0),
        minutosParaHora(f.totalHorasTrabalhadasMinutos),
        minutosParaHora(f.totalHorasNominaisMinutos),
        minutosParaHora(l.saldoAnteriorBase, true),
        minutosParaHora(f.bancoCreditosMesMinutos),
        minutosParaHora(f.bancoDebitosMesMinutos),
        minutosParaHora(f.saldoLiquidoMesMinutos, true),
        minutosParaHora(f.saldoAcumuladoFinalMinutos, true),
        minutosParaHora(f.totalHE50Minutos),
        minutosParaHora(f.totalHE100Minutos),
        minutosParaHora(f.totalHE100SabadoMinutos || 0),
        minutosParaHora(f.totalAdicionalNoturnoMinutos),
        fmtNumCSV(f.valorEstimadoHE50 || 0),
        fmtNumCSV(f.valorEstimadoHE100 || 0),
        fmtNumCSV(f.valorEstimadoHE100Sabado || 0),
        fmtNumCSV(f.valorEstimadoAdicNoturno || 0),
        fmtNumCSV(f.valorTotalProventosExtras || 0),
        statusLabel,
      ].join(";");
    });

    const conteudo = "\uFEFF" + [cabecalho, ...linhas].join("\n");
    const blob = new Blob([conteudo], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `fechamento_mensal_banco_${mesSelecionado.replace("/", "-")}.csv`;
    link.click();
    URL.revokeObjectURL(url);

    onNotificar?.(
      "sucesso",
      "Planilha CSV Exportada",
      `Arquivo de fechamento de ${mesSelecionado} pronto para Excel / Folha.`
    );
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho e Controles de Competência */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="text-base sm:text-lg font-extrabold text-white tracking-tight flex items-center gap-2">
              <Wallet className="w-5 h-5 text-sky-400" />
              Relatório de Fechamento Mensal &amp; Banco de Horas
            </h3>
            <span className="px-2.5 py-0.5 rounded-lg bg-sky-500/10 border border-sky-500/20 text-xs font-mono font-bold text-sky-300">
              {mesSelecionado}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Consolidado de horas trabalhadas, extras (50% / 100% / noturno) e atualização automática do Banco de Horas por colaborador.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Seletor de Mês */}
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-1">
            <button
              type="button"
              onClick={() => {
                setMesSelecionado((prev) => deslocarMesAno(prev, -1));
                setSelecionadosIds([]);
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="Mês anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 px-2">
              <Calendar className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <select
                value={mesSelecionado}
                onChange={(e) => {
                  setMesSelecionado(e.target.value);
                  setSelecionadosIds([]);
                }}
                className="bg-transparent text-xs font-mono font-bold text-white focus:outline-none cursor-pointer pr-1"
              >
                {opcoesMesComAtual.map((op) => (
                  <option key={op.valor} value={op.valor} className="bg-slate-900 text-white">
                    {op.rotulo}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                setMesSelecionado((prev) => deslocarMesAno(prev, 1));
                setSelecionadosIds([]);
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="Próximo mês"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportarRelatorioCSV}
            disabled={linhasFiltradas.length === 0}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition-all whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            CSV / Excel
          </button>

          <button
            type="button"
            onClick={handleExportarRelatorioPDF}
            disabled={linhasFiltradas.length === 0}
            className="px-3.5 py-2 rounded-xl bg-sky-600/15 hover:bg-sky-600/25 disabled:opacity-40 text-sky-300 border border-sky-500/30 text-xs font-bold flex items-center gap-1.5 transition-all whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            Baixar PDF
          </button>

          <button
            type="button"
            onClick={() => abrirConfirmacaoParaLinhas(linhasElegiveisEmLote)}
            disabled={linhasElegiveisEmLote.length === 0}
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <ShieldCheck className="w-4 h-4" />
            {selecionadosIds.length > 0
              ? `Atualizar Banco (${linhasElegiveisEmLote.length} sel.)`
              : `Fechar Mês & Atualizar Banco (${linhasElegiveisEmLote.length})`}
          </button>
        </div>
      </div>

      {/* KPIs Consolidados */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider">
            <span>Colaboradores</span>
            <Users className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-mono font-extrabold text-white tabular-nums">
            {linhasFiltradas.length}
          </div>
          <div className="flex items-center gap-2 text-[11px] font-medium flex-wrap">
            <span className="text-emerald-400 font-mono tabular-nums">{totais.qtdAtualizados} atualizados</span>
            <span className="text-slate-600">•</span>
            <span className="text-sky-300 font-mono tabular-nums">{totais.qtdPendentes} pendentes</span>
            {totais.qtdDivergentes > 0 && (
              <>
                <span className="text-slate-600">•</span>
                <span className="text-amber-400 font-mono tabular-nums">{totais.qtdDivergentes} divergentes</span>
              </>
            )}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider">
            <span>Horas Trabalhadas</span>
            <Clock className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-mono font-extrabold text-white tabular-nums">
            {minutosParaTextoExtenso(totais.trabalhadasMin, false)}
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
            Previsto: {minutosParaTextoExtenso(totais.nominaisMin, false)} ({totais.diasTrabalhados} dias trab.)
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider">
            <span>Saldo Gerado no Mês (1:1)</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div
            className={`text-2xl font-mono font-extrabold tabular-nums ${
              totais.bancoLiquidoMesMin >= 0 ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            {minutosParaTextoExtenso(totais.bancoLiquidoMesMin, true)}
          </div>
          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
            <span className="text-emerald-400">+{minutosParaHora(totais.bancoCreditosMin)}</span>
            <span className="text-slate-600">/</span>
            <span className="text-rose-400">-{minutosParaHora(totais.bancoDebitosMin)}</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider">
            <span>Banco Atualizado &amp; Extras</span>
            <Wallet className="w-4 h-4 text-amber-400" />
          </div>
          <div
            className={`text-2xl font-mono font-extrabold tabular-nums ${
              totais.bancoFinalMin >= 0 ? "text-sky-300" : "text-rose-400"
            }`}
          >
            {minutosParaTextoExtenso(totais.bancoFinalMin, true)}
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
            HE 50%: {minutosParaHora(totais.he50Min)} • 100%: {minutosParaHora(totais.he100Min)}
            {totais.noturnoMin > 0 && ` • Not.: ${minutosParaHora(totais.noturnoMin)}`}
          </div>
        </div>
      </div>

      {/* Impacto Financeiro Estimado na Folha (HE 100% / Sábado DSR 5x2 / HE 50% / Noturno) */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-sky-400" />
            Impacto Financeiro Estimado na Folha — {mesSelecionado}
          </div>
          <span className="text-[11px] font-mono text-sky-300">
            {totais.qtdSabadoDSR} de {linhasFiltradas.length} colab. em regime Sábado DSR (5x2 — 100%)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
          <div className="bg-slate-950 border border-amber-500/25 rounded-xl p-3.5 space-y-1">
            <span className="text-[10px] font-bold text-amber-300/90 uppercase tracking-wider block">
              HE 100% Total (Dom / Fer / Sáb. DSR)
            </span>
            <div className="text-lg font-mono font-extrabold text-amber-300 tabular-nums">
              {formatarMoedaBRL(totais.valorHE100)}
            </div>
            <div className="text-[11px] text-slate-400 font-mono tabular-nums">
              {minutosParaHora(totais.he100Min)} no mês
              {totais.he100SabadoMin > 0
                ? ` • Sáb. DSR: ${minutosParaHora(totais.he100SabadoMin)} (${formatarMoedaBRL(totais.valorHE100Sabado)})`
                : " • Sáb. DSR: 00:00"}
            </div>
          </div>

          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              HE 50% (Excedente / Almoço)
            </span>
            <div className="text-lg font-mono font-extrabold text-sky-300 tabular-nums">
              {formatarMoedaBRL(totais.valorHE50)}
            </div>
            <div className="text-[11px] text-slate-400 font-mono tabular-nums">
              {minutosParaHora(totais.he50Min)} apuradas (+50%)
            </div>
          </div>

          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Adicional Noturno ({criterios.percentualAdicionalNoturno}%)
            </span>
            <div className="text-lg font-mono font-extrabold text-sky-300 tabular-nums">
              {formatarMoedaBRL(totais.valorNoturno)}
            </div>
            <div className="text-[11px] text-slate-400 font-mono tabular-nums">
              {minutosParaHora(totais.noturnoMin)} (22h às 05h)
            </div>
          </div>

          <div className="bg-slate-950 border border-emerald-500/25 rounded-xl p-3.5 space-y-1">
            <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider block">
              Total Proventos Extras (Est.)
            </span>
            <div className="text-lg font-mono font-extrabold text-emerald-400 tabular-nums">
              {formatarMoedaBRL(totais.valorTotalExtras)}
            </div>
            <div className="text-[11px] text-slate-400 font-sans">
              Base salário/220h (sem reflexos DSR/encargos)
            </div>
          </div>
        </div>
      </div>

      {/* Barra de Filtros */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Buscar colaborador por nome, cargo ou departamento..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={deptoFiltro}
            onChange={(e) => setDeptoFiltro(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 font-semibold focus:outline-none focus:border-sky-500 cursor-pointer"
          >
            <option value="todos">Todos os Departamentos</option>
            {departamentosDisponiveis.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={statusFiltro}
            onChange={(e) => setStatusFiltro(e.target.value as any)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 font-semibold focus:outline-none focus:border-sky-500 cursor-pointer"
          >
            <option value="todos">Status do Banco: Todos</option>
            <option value="pendente">Pendentes de Atualização</option>
            <option value="atualizado">Já Atualizados</option>
            <option value="divergente">Divergentes (Recalcular)</option>
          </select>
        </div>
      </div>

      {/* Tabela Consolidada por Colaborador */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
        {linhasFiltradas.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <Users className="w-9 h-9 text-slate-600 mx-auto" />
            <div className="text-sm font-bold text-white">Nenhum colaborador encontrado neste filtro</div>
            <p className="text-xs text-slate-400">
              Ajuste a busca, departamento ou competência para visualizar o relatório mensal.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-950/90 border-b border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <th className="py-3.5 px-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={todosFiltradosSelecionados}
                      onChange={handleToggleTodos}
                      className="rounded border-slate-700 bg-slate-900 text-sky-500 focus:ring-sky-500 cursor-pointer"
                      aria-label="Selecionar todos"
                    />
                  </th>
                  <th className="py-3.5 px-3 min-w-[200px]">Colaborador</th>
                  <th className="py-3.5 px-3 text-center whitespace-nowrap">Freq.</th>
                  <th className="py-3.5 px-3 text-right whitespace-nowrap">Horas Geradas</th>
                  <th className="py-3.5 px-3 text-right whitespace-nowrap">Banco Anterior</th>
                  <th className="py-3.5 px-3 text-right whitespace-nowrap">Movimento Mês</th>
                  <th className="py-3.5 px-3 text-right whitespace-nowrap">Banco Atualizado</th>
                  <th className="py-3.5 px-3 text-right whitespace-nowrap">Extras (HE / Not.)</th>
                  <th className="py-3.5 px-3 text-center whitespace-nowrap">Status Banco</th>
                  <th className="py-3.5 px-3 text-right whitespace-nowrap">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {linhasFiltradas.map((linha) => {
                  const { colaborador: c, fechamento: f, saldoAnteriorBase, statusBanco } = linha;
                  const selecionado = selecionadosIds.includes(c.id);

                  return (
                    <tr
                      key={c.id}
                      className={`hover:bg-slate-800/35 transition-colors ${
                        selecionado ? "bg-sky-950/25" : ""
                      }`}
                    >
                      <td className="py-3.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={selecionado}
                          onChange={() => handleToggleLinha(c.id)}
                          className="rounded border-slate-700 bg-slate-900 text-sky-500 focus:ring-sky-500 cursor-pointer"
                          aria-label={`Selecionar ${c.nome}`}
                        />
                      </td>

                      <td className="py-3.5 px-3">
                        <div className="font-bold text-white">{c.nome}</div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap">
                          <span>{c.cargo}</span>
                          <span className="text-slate-600">•</span>
                          <span className="text-sky-400/90 font-medium">{c.departamento || "Geral"}</span>
                          {f.sabadoComoDSRAtivo && (
                            <>
                              <span className="text-slate-600">•</span>
                              <span className="text-sky-300 font-semibold">Sáb. DSR 100%</span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-center font-mono tabular-nums whitespace-nowrap">
                        <div className="font-bold text-slate-200">{f.diasTrabalhados}d</div>
                        {(f.diasFalta > 0 || f.diasAtestado > 0 || (f.diasAbonados || 0) > 0 || (f.totalMinutosAbonados || 0) > 0 || (f.diasFerias || 0) > 0) && (
                          <div className="text-[10px] space-x-1.5 flex items-center justify-center flex-wrap">
                            {f.diasFalta > 0 && <span className="text-rose-400">{f.diasFalta}f</span>}
                            {f.diasAtestado > 0 && <span className="text-sky-400">{f.diasAtestado}at</span>}
                            {(f.diasAbonados || 0) > 0 && (
                              <span className="text-emerald-400" title="Dias abonados">{f.diasAbonados}ab</span>
                            )}
                            {(f.totalMinutosAbonados || 0) > 0 && (
                              <span className="text-emerald-400" title="Horas abonadas">
                                {minutosParaHora(f.totalMinutosAbonados || 0)}ab
                              </span>
                            )}
                            {(f.diasFerias || 0) > 0 && <span className="text-sky-400">{f.diasFerias}fér</span>}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-bold text-white">
                          {minutosParaHora(f.totalHorasTrabalhadasMinutos)}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Prev: {minutosParaHora(f.totalHorasNominaisMinutos)}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={
                            saldoAnteriorBase >= 0 ? "text-slate-300" : "text-rose-400"
                          }
                        >
                          {minutosParaHora(saldoAnteriorBase, true)}
                        </span>
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div
                          className={`font-bold ${
                            f.saldoLiquidoMesMinutos >= 0 ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {minutosParaHora(f.saldoLiquidoMesMinutos, true)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          <span className="text-emerald-400/90">+{minutosParaHora(f.bancoCreditosMesMinutos)}</span>
                          {" / "}
                          <span className="text-rose-400/90">-{minutosParaHora(f.bancoDebitosMesMinutos)}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={`font-extrabold text-sm ${
                            f.saldoAcumuladoFinalMinutos >= 0 ? "text-sky-300" : "text-rose-400"
                          }`}
                        >
                          {minutosParaHora(f.saldoAcumuladoFinalMinutos, true)}
                        </span>
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-bold text-amber-300">
                          50%: {minutosParaHora(f.totalHE50Minutos)} | 100%: {minutosParaHora(f.totalHE100Minutos)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Not.: {minutosParaHora(f.totalAdicionalNoturnoMinutos)}
                          {(f.valorTotalProventosExtras || 0) > 0 && (
                            <span className="text-emerald-400 font-semibold">
                              {" "}• {formatarMoedaBRL(f.valorTotalProventosExtras)}
                            </span>
                          )}
                        </div>
                        {(f.totalHE100SabadoMinutos || 0) > 0 && (
                          <div className="text-[10px] text-sky-300">
                            Sáb. DSR: {minutosParaHora(f.totalHE100SabadoMinutos || 0)} ({formatarMoedaBRL(f.valorEstimadoHE100Sabado || 0)})
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        {statusBanco === "atualizado" && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-[11px] font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Atualizado
                          </span>
                        )}
                        {statusBanco === "divergente" && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 text-[11px] font-bold">
                            <AlertTriangle className="w-3.5 h-3.5" /> Divergente
                          </span>
                        )}
                        {statusBanco === "pendente" && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/25 text-sky-300 text-[11px] font-bold">
                            <Clock className="w-3.5 h-3.5" /> Pendente
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onAbrirEspelho(c.id, mesSelecionado)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                            title="Abrir Espelho Individual"
                          >
                            <Eye className="w-3.5 h-3.5 text-sky-400" />
                            Espelho
                          </button>

                          {statusBanco !== "atualizado" && (
                            <button
                              type="button"
                              onClick={() => abrirConfirmacaoParaLinhas([linha])}
                              className="px-2.5 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600 text-sky-300 hover:text-white border border-sky-500/30 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                              title={
                                statusBanco === "divergente"
                                  ? "Reaplicar diferença no Banco de Horas"
                                  : "Aplicar fechamento no Banco de Horas"
                              }
                            >
                              <RefreshCw className="w-3 h-3" />
                              {statusBanco === "divergente" ? "Reaplicar" : "Aplicar"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-950 border-t-2 border-slate-800 text-xs font-mono tabular-nums">
                  <td className="py-3.5 px-3" />
                  <td className="py-3.5 px-3 font-sans font-extrabold text-white">
                    TOTAIS ({linhasFiltradas.length} colaboradores)
                  </td>
                  <td className="py-3.5 px-3 text-center font-bold text-slate-200">
                    {totais.diasTrabalhados}d
                  </td>
                  <td className="py-3.5 px-3 text-right font-bold text-white">
                    {minutosParaHora(totais.trabalhadasMin)}
                  </td>
                  <td className="py-3.5 px-3 text-right font-bold text-slate-300">
                    {minutosParaHora(totais.bancoAnteriorMin, true)}
                  </td>
                  <td
                    className={`py-3.5 px-3 text-right font-bold ${
                      totais.bancoLiquidoMesMin >= 0 ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {minutosParaHora(totais.bancoLiquidoMesMin, true)}
                  </td>
                  <td
                    className={`py-3.5 px-3 text-right font-extrabold ${
                      totais.bancoFinalMin >= 0 ? "text-sky-300" : "text-rose-400"
                    }`}
                  >
                    {minutosParaHora(totais.bancoFinalMin, true)}
                  </td>
                  <td className="py-3.5 px-3 text-right font-extrabold text-amber-300 whitespace-nowrap">
                    <div>50%: {minutosParaHora(totais.he50Min)} | 100%: {minutosParaHora(totais.he100Min)}</div>
                    <div className="text-[10px] text-slate-400 font-normal">
                      Not.: {minutosParaHora(totais.noturnoMin)} • <span className="text-emerald-400 font-bold">{formatarMoedaBRL(totais.valorTotalExtras)}</span>
                    </div>
                  </td>
                  <td colSpan={2} className="py-3.5 px-3 text-right font-sans text-[11px] text-slate-400">
                    Competência {mesSelecionado}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Modal de Confirmação de Atualização do Banco de Horas */}
      {confirmacaoItens && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <div>
                  <h4 className="text-sm font-extrabold text-white">
                    Confirmar Fechamento &amp; Atualização de Banco de Horas ({mesSelecionado})
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    O saldo acumulado final de cada colaborador listado abaixo será gravado como novo saldo do Banco de Horas e registrado no Histórico.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !estaAplicando && setConfirmacaoItens(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/80 px-5 py-2">
              {confirmacaoItens.map((item) => (
                <div
                  key={item.colaboradorId}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-white">{item.colaboradorNome}</div>
                    <div className="text-[11px] text-slate-400">
                      {item.jaAplicadoAntes
                        ? "Reaplicação por ajuste de batidas nesta competência"
                        : "Fechamento inicial desta competência"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 font-mono tabular-nums text-xs">
                    <span className="text-slate-400">
                      {minutosParaHora(item.saldoAnteriorBase, true)}
                    </span>
                    <span className="text-slate-600">+</span>
                    <span
                      className={
                        item.fechamento.saldoLiquidoMesMinutos >= 0
                          ? "text-emerald-400"
                          : "text-rose-400"
                      }
                    >
                      ({minutosParaHora(item.fechamento.saldoLiquidoMesMinutos, true)})
                    </span>
                    <span className="text-slate-600">=</span>
                    <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 font-bold text-sky-300">
                      {minutosParaHora(item.novoSaldoColabMinutos, true)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="px-5 py-4 bg-slate-950 border-t border-slate-800 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={estaAplicando}
                onClick={() => setConfirmacaoItens(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={estaAplicando}
                onClick={handleConfirmarAplicacao}
                className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                {estaAplicando
                  ? "Atualizando..."
                  : `Confirmar Atualização (${confirmacaoItens.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
