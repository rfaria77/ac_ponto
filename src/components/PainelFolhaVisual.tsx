import React, { useState, useEffect, useMemo } from "react";
import {
  Calendar,
  Clock,
  Printer,
  Download,
  Share2,
  RefreshCw,
  Plus,
  CheckCircle2,
  AlertCircle,
  Eye,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  User,
  Zap,
  Trash2,
  Search,
  Filter,
  HeartPulse,
  Stethoscope,
  FileCheck2,
  Palmtree,
  CalendarClock,
  CalendarCheck,
} from "lucide-react";
import {
  BatidaDia,
  CriteriosApuracao,
  EscalaCatalogoBasica,
  ResumoMensalFechamento,
  VigenciaEscalaColab,
  calcularFechamentoMensal,
  calcularSaldoAnteriorAutomaticoParaMes,
  gerarDiasMes,
  minutosParaHora,
  minutosParaTextoExtenso,
  horaParaMinutos,
  calcularDuracaoMinutos,
  sincronizarBatidasComDias,
  mapearCampoParaTipoBatida,
  normalizarHoraEntrada,
  normalizarDataParaDDMMYYYY,
  obterResumoEscalasNoMes,
  resolverHorarioParaData,
} from "../lib/calculosPonto";
import { db, cleanForFirestore } from "../lib/firebaseClient";
import { collection, doc, setDoc, deleteDoc, onSnapshot } from "firebase/firestore";
import jsPDF from "jspdf";

export interface ColaboradorVisual {
  id: string;
  nome: string;
  cargo: string;
  departamento: string;
  salarioBase: number;
  saldoAnteriorBancoMinutos: number;
  dataInicioSaldo?: string;
  escalaId?: string;
  fotoCadastro?: string;
  horarioTrabalho?: any;
  historicoEscalas?: VigenciaEscalaColab[];
  historicoBancoFechamentos?: Record<string, any>;
}

interface PainelFolhaVisualProps {
  colaboradores: ColaboradorVisual[];
  colaboradorSelecionadoId?: string;
  criterios: CriteriosApuracao;
  escalas?: EscalaCatalogoBasica[];
  comprovantes: any[];
  solicitacoes: any[];
  userRole?: "admin" | "funcionario" | "escolha";
  resolverHorarioColab?: (colab: ColaboradorVisual) => any;
  onShowToast?: (tipo: "sucesso" | "erro" | "aviso", titulo: string, msg: string, acao?: { rotulo: string; onClick: () => void }) => void;
  onAbrirModalFerias?: (colaboradorId: string) => void;
  onAbrirModalAlterarEscala?: (colaboradorId: string) => void;
  onVoltar?: () => void;
}

export const PainelFolhaVisual: React.FC<PainelFolhaVisualProps> = ({
  colaboradores,
  colaboradorSelecionadoId: colabIdProp,
  criterios,
  escalas,
  comprovantes,
  solicitacoes,
  userRole,
  resolverHorarioColab,
  onShowToast,
  onAbrirModalFerias,
  onAbrirModalAlterarEscala,
  onVoltar,
}) => {
  // Colaborador Selecionado
  const [colabId, setColabId] = useState<string>(() => {
    return colabIdProp || (colaboradores.length > 0 ? colaboradores[0].id : "");
  });

  useEffect(() => {
    if (colabIdProp && (userRole === "funcionario" || colabIdProp !== colabId)) {
      setColabId(colabIdProp);
    }
  }, [colabIdProp, userRole]);

  // Competência Mês/Ano (Padrão: Mês e ano atuais atualizados em tempo real)
  const [ano, setAno] = useState<number>(() => new Date().getFullYear());
  const [mes, setMes] = useState<number>(() => new Date().getMonth() + 1); // 1-12 (Mês atual em tempo real)

  const colaboradorAtual = useMemo(() => {
    return colaboradores.find((c) => c.id === colabId) || colaboradores[0] || null;
  }, [colaboradores, colabId]);

  const atestadosColab = useMemo(() => {
    if (!colaboradorAtual) return [];
    return solicitacoes.filter((item) => 
      item.colaboradorId === colaboradorAtual.id &&
      (item.status === "Aprovado" || item.status === "Abonado") &&
      item.tipo?.includes("Atestado")
    );
  }, [colaboradorAtual?.id, solicitacoes]);

  const diasFolha = useMemo(() => {
    if (!colaboradorAtual) return [];
    const base = gerarDiasMes(ano, mes, criterios.feriadosFixos);
    const sincronizados = sincronizarBatidasComDias(
      base,
      comprovantes,
      solicitacoes,
      colaboradorAtual.id,
      mes,
      ano
    );

    // Salva no localStorage para cache rápido
    const chaveStorage = `folha_visual_${colaboradorAtual.id}_${ano}_${mes}`;
    localStorage.setItem(chaveStorage, JSON.stringify(sincronizados));
    
    return sincronizados;
  }, [colaboradorAtual?.id, ano, mes, solicitacoes, comprovantes, criterios]);

  const [celulaAtualizada, setCelulaAtualizada] = useState<{ dia: number; campo: string } | null>(null);
  const [ultimoRegistroTempoReal, setUltimoRegistroTempoReal] = useState<string | null>(null);
  const [totalBatidasRecebidas, setTotalBatidasRecebidas] = useState<number>(0);
  const [modalEdicaoAberta, setModalEdicaoAberta] = useState<boolean>(false);
  const [diaEditando, setDiaEditando] = useState<BatidaDia | null>(null);

  // Estados para Lançamento Rápido de Atestado Médico
  const [modalAtestadoAberta, setModalAtestadoAberta] = useState<boolean>(false);
  const [atestadoDataInicio, setAtestadoDataInicio] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [atestadoQtdDias, setAtestadoQtdDias] = useState<number>(1);
  const [atestadoTipo, setAtestadoTipo] = useState<string>("integral");
  const [atestadoCidMotivo, setAtestadoCidMotivo] = useState<string>("");

  // Estados para Abono de Dias ou Horas com Motivo (aparece na folha e PDF)
  const [modalAbonoAberta, setModalAbonoAberta] = useState<boolean>(false);
  const [abonoModo, setAbonoModo] = useState<"dias" | "horas">("dias");
  const [abonoDataInicio, setAbonoDataInicio] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [abonoQtdDias, setAbonoQtdDias] = useState<number>(1);
  const [abonoHorasStr, setAbonoHorasStr] = useState<string>("02:00");
  const [abonoMotivo, setAbonoMotivo] = useState<string>("");
  const [diaAbonoMotivoRapido, setDiaAbonoMotivoRapido] = useState<string>("");
  const [diaAbonoHorasRapido, setDiaAbonoHorasRapido] = useState<string>("02:00");

  const MOTIVOS_ABONO_SUGERIDOS = [
    "Consulta / Declaração médica",
    "Doação de sangue",
    "Dispensa autorizada",
    "Serviço externo",
    "Falecimento / Luto",
    "Casamento",
    "Compensação interna",
  ];



  const prevComprovantesLength = React.useRef(comprovantes.length);
  useEffect(() => {
    if (comprovantes.length > prevComprovantesLength.current) {
      const novaBatida = comprovantes[0]; // Assume que as novas estão no topo ou apenas pega a última processada
      if (novaBatida && novaBatida.colaboradorId === colaboradorAtual?.id) {
        const partes = (novaBatida.data || "").split("/");
        if (partes.length === 3 && parseInt(partes[1], 10) === mes && parseInt(partes[2], 10) === ano) {
          const diaComp = parseInt(partes[0], 10);
          const tipo = (novaBatida.tipoBatida || "").toLowerCase();
          let campo = "";
          if (tipo.includes("entrada 1") || tipo === "entrada1") campo = "entrada1";
          else if (tipo.includes("almoço") && tipo.includes("saída")) campo = "saida1";
          else if (tipo.includes("almoço") && tipo.includes("retorno")) campo = "entrada2";
          else if (tipo.includes("saída") || tipo.includes("expediente")) campo = "saida2";

          if (campo) {
            setCelulaAtualizada({ dia: diaComp, campo });
            setUltimoRegistroTempoReal(new Date().toLocaleTimeString("pt-BR"));
            setTimeout(() => setCelulaAtualizada(null), 4000);
          }
        }
      }
    }
    prevComprovantesLength.current = comprovantes.length;
  }, [comprovantes, colaboradorAtual?.id, mes, ano]);

  // Apuração do mês atual em tempo real
  const resumoMes: ResumoMensalFechamento = useMemo(() => {
    if (!colaboradorAtual || diasFolha.length === 0) {
      return {
        colaboradorNome: colaboradorAtual?.nome || "Colaborador",
        colaboradorCargo: colaboradorAtual?.cargo || "Cargo",
        colaboradorId: colaboradorAtual?.id,
        mesAno: `${String(mes).padStart(2, "0")}/${ano}`,
        diasTrabalhados: 0,
        diasFalta: 0,
        diasAtestado: 0,
        diasFerias: 0,
        totalHorasTrabalhadasMinutos: 0,
        totalHorasNominaisMinutos: 0,
        saldoAnteriorBancoMinutos: 0,
        bancoCreditosMesMinutos: 0,
        bancoDebitosMesMinutos: 0,
        saldoLiquidoMesMinutos: 0,
        saldoAcumuladoFinalMinutos: 0,
        totalHE50Minutos: 0,
        totalHE100Minutos: 0,
        totalAdicionalNoturnoMinutos: 0,
        salarioBase: 2450,
        valorHora: 11.14,
        valorEstimadoHE50: 0,
        valorEstimadoHE100: 0,
        valorEstimadoAdicNoturno: 0,
        valorTotalProventosExtras: 0,
        dias: diasFolha,
      };
    }

    const mesAnoStr = `${String(mes).padStart(2, "0")}/${ano}`;
    const horarioResolvido = resolverHorarioColab
      ? resolverHorarioColab(colaboradorAtual)
      : colaboradorAtual.horarioTrabalho;

    const saldoAnteriorAuto = calcularSaldoAnteriorAutomaticoParaMes({
      colaborador: colaboradorAtual,
      mesAnoAlvo: mesAnoStr,
      criterios,
      comprovantes,
      solicitacoes,
      horarioNominal: horarioResolvido,
      escalasCatalogo: escalas,
    });

    return calcularFechamentoMensal(diasFolha, criterios, {
      colaboradorNome: colaboradorAtual.nome,
      colaboradorCargo: colaboradorAtual.cargo,
      colaboradorId: colaboradorAtual.id,
      mesAno: mesAnoStr,
      salarioBase: colaboradorAtual.salarioBase,
      saldoAnteriorBancoMinutos: saldoAnteriorAuto,
      horarioNominal: horarioResolvido,
      escalaIdPadrao: colaboradorAtual.escalaId,
      historicoEscalas: colaboradorAtual.historicoEscalas,
      escalasCatalogo: escalas,
    });
  }, [diasFolha, colaboradorAtual, mes, ano, criterios, escalas, comprovantes, solicitacoes, resolverHorarioColab]);

  const escalasAtivasNoMes = useMemo(() => {
    if (!colaboradorAtual) return [];
    const horarioPadrao = resolverHorarioColab
      ? resolverHorarioColab(colaboradorAtual)
      : colaboradorAtual.horarioTrabalho;
    return obterResumoEscalasNoMes({
      mes,
      ano,
      horarioPadrao,
      escalaIdPadrao: colaboradorAtual.escalaId,
      historicoEscalas: colaboradorAtual.historicoEscalas,
      escalasCatalogo: escalas,
    });
  }, [colaboradorAtual, mes, ano, escalas, resolverHorarioColab]);

  // Zerar todas as batidas da folha do mês atual
  const handleZerarBatidasMes = async () => {
    if (!colaboradorAtual) return;
    
    // 1. Deleta batidas (comprovantes) do Firestore para este mês
    const compsParaDeletar = comprovantes.filter(c => {
      if (c.colaboradorId !== colaboradorAtual.id) return false;
      const data = c.data || "";
      let mesC = 0, anoC = 0;
      if (data.includes("/")) {
        const p = data.split("/");
        mesC = parseInt(p[1], 10);
        anoC = parseInt(p[2], 10);
      } else if (data.includes("-")) {
        const p = data.split("-");
        if (p[0].length === 4) { // YYYY-MM-DD
          mesC = parseInt(p[1], 10);
          anoC = parseInt(p[0], 10);
        } else { // DD-MM-YYYY
          mesC = parseInt(p[1], 10);
          anoC = parseInt(p[2], 10);
        }
      }
      return mesC === mes && anoC === ano;
    });

    const promessasDelecao: Promise<void>[] = [];
    for (const c of compsParaDeletar) {
      promessasDelecao.push(deleteDoc(doc(db, "comprovantes_ponto", c.id)));
    }

    // 2. Deleta atestados (solicitacoes) do Firestore para este mês
    const solicsParaDeletar = solicitacoes.filter(s => {
      if (s.colaboradorId !== colaboradorAtual.id) return false;
      const data = s.dataOcorrencia || "";
      let mesS = 0, anoS = 0;
      if (data.includes("/")) {
        const p = data.split("/");
        mesS = parseInt(p[1], 10);
        anoS = parseInt(p[2], 10);
      } else if (data.includes("-")) {
        const p = data.split("-");
        if (p[0].length === 4) { // YYYY-MM-DD
          mesS = parseInt(p[1], 10);
          anoS = parseInt(p[0], 10);
        } else { // DD-MM-YYYY
          mesS = parseInt(p[1], 10);
          anoS = parseInt(p[2], 10);
        }
      }
      return mesS === mes && anoS === ano;
    });

    for (const s of solicsParaDeletar) {
      promessasDelecao.push(deleteDoc(doc(db, "solicitacoes_ajustes", s.id)));
    }

    // 3. Deleta o documento de cache da folha (limpeza completa do banco)
    promessasDelecao.push(deleteDoc(doc(db, "folhas_ponto", `${colaboradorAtual.id}_${ano}_${mes}`)));

    // Executa todas as deleções
    await Promise.all(promessasDelecao).catch(console.warn);

    // Limpa localStorage local
    const chaveStorage = `folha_visual_${colaboradorAtual.id}_${ano}_${mes}`;
    localStorage.removeItem(chaveStorage);
    
    if (onShowToast) {
      onShowToast("sucesso", "Folha Zerada", "Todos os dados do mês foram removidos do banco de dados.", {
        rotulo: "Desfazer",
        onClick: async () => {
          // Restaura batidas
          for (const c of compsParaDeletar) {
            await setDoc(doc(db, "comprovantes_ponto", c.id), cleanForFirestore(c)).catch(() => {});
          }
          // Restaura atestados
          for (const s of solicsParaDeletar) {
            await setDoc(doc(db, "solicitacoes_ajustes", s.id), cleanForFirestore(s)).catch(() => {});
          }
        }
      });
    }
  };

  // Salvar alteração de batida manual
  const handleSalvarEdicaoDia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!diaEditando || !colaboradorAtual) return;

    // Estado anterior para desfazer
    const diaAnterior = diasFolha.find(d => d.dia === diaEditando.dia);

    // 1. INTEGRAÇÃO: Salva batidas individuais no Firestore para persistência real e sincronização com o Espelho
    const camposBatida = ["entrada1", "saida1", "entrada2", "saida2", "entrada3", "saida3"] as const;
    const dataStr = `${String(diaEditando.dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}`;

    for (const campo of camposBatida) {
      const valorBruto = diaEditando[campo] || "";
      const horaNorm = normalizarHoraEntrada(valorBruto);
      // ID determinístico para evitar duplicatas ao editar o mesmo dia/campo
      const punchId = `COMP_MANUAL_${colaboradorAtual.id}_${dataStr.replace(/\//g, "")}_${campo}`;

      const comprovantesMesmoSlot = comprovantes.filter((c) => {
        if (c.colaboradorId !== colaboradorAtual.id) return false;
        const dataNorm = normalizarDataParaDDMMYYYY(c.data || "");
        return dataNorm === dataStr && mapearCampoParaTipoBatida(c.tipoBatida || "") === campo;
      });

      if (horaNorm) {
        // Remove batidas duplicadas/antigas de outros IDs no mesmo slot para evitar conflito
        for (const dup of comprovantesMesmoSlot) {
          if (dup.id !== punchId) {
            await deleteDoc(doc(db, "comprovantes_ponto", dup.id)).catch(() => {});
          }
        }

        const mapaNomes: Record<string, string> = {
          entrada1: "Entrada 1",
          saida1: "Saída Almoço",
          entrada2: "Retorno Almoço",
          saida2: "Saída Expediente",
          entrada3: "Entrada Noite",
          saida3: "Saída Noite",
        };

        const novoComprovante = {
          id: punchId,
          colaboradorId: colaboradorAtual.id,
          colaboradorNome: colaboradorAtual.nome,
          colaboradorCargo: colaboradorAtual.cargo,
          tipoBatida: mapaNomes[campo],
          data: dataStr,
          hora: horaNorm,
          timestampIso: new Date().toISOString(),
          origem: "Ajuste Manual Visual",
          empresa: {
            razaoSocial: "A&C CONTROLES E SERVICOS LTDA",
            cnpj: "04.567.890/0001-23",
          }
        };

        await setDoc(doc(db, "comprovantes_ponto", punchId), cleanForFirestore(novoComprovante)).catch(console.warn);
      } else if (!valorBruto || valorBruto.trim() === "" || valorBruto.trim() === "--:--") {
        // Se o valor for removido manualmente, deleta TODOS os comprovantes do mesmo slot e marca solicitações antigas como substituídas
        await deleteDoc(doc(db, "comprovantes_ponto", punchId)).catch(() => {});
        for (const dup of comprovantesMesmoSlot) {
          await deleteDoc(doc(db, "comprovantes_ponto", dup.id)).catch(() => {});
        }
        const solicsMesmoSlot = solicitacoes.filter((s) => {
          if (s.colaboradorId !== colaboradorAtual.id) return false;
          if (s.tipo !== "Esquecimento de Ponto" || s.campoBatida !== campo) return false;
          if (s.status !== "Aprovado" && s.status !== "Abonado") return false;
          return normalizarDataParaDDMMYYYY(s.dataOcorrencia || "") === dataStr;
        });
        for (const sol of solicsMesmoSlot) {
          await setDoc(doc(db, "solicitacoes_ajustes", sol.id), { status: "Substituído" }, { merge: true }).catch(() => {});
        }
      }
    }

    setModalEdicaoAberta(false);
    setDiaEditando(null);

    // Notificação com Desfazer
    if (onShowToast) {
      onShowToast("sucesso", "Batidas Salvas", `Os horários do dia ${diaEditando.dia} foram atualizados.`, {
        rotulo: "Desfazer",
        onClick: async () => {
          if (!diaAnterior) return;
          // Reverte no Firestore (batidas individuais)
          for (const campo of camposBatida) {
            const valAnt = diaAnterior[campo];
            const punchId = `COMP_MANUAL_${colaboradorAtual.id}_${dataStr.replace(/\//g, "")}_${campo}`;
            if (valAnt && valAnt.length === 5) {
               // Restaurar valor anterior (simplificado: apenas salva o antigo)
               // Para um desfazer real robusto, precisaríamos de mais metadados, 
               // mas salvar o valor anterior sobre o ID determinístico funciona.
               const mapaNomes: Record<string, string> = {
                entrada1: "Entrada 1", saida1: "Saída Almoço", entrada2: "Retorno Almoço", 
                saida2: "Saída Expediente", entrada3: "Entrada Noite", saida3: "Saída Noite",
              };
              await setDoc(doc(db, "comprovantes_ponto", punchId), cleanForFirestore({
                id: punchId, colaboradorId: colaboradorAtual.id, colaboradorNome: colaboradorAtual.nome,
                colaboradorCargo: colaboradorAtual.cargo, tipoBatida: mapaNomes[campo],
                data: dataStr, hora: valAnt, timestampIso: new Date().toISOString(),
                origem: "Desfazer Ajuste Manual",
                empresa: { razaoSocial: "A&C CONTROLES E SERVICOS LTDA", cnpj: "04.567.890/0001-23" }
              })).catch(() => {});
            } else {
              await deleteDoc(doc(db, "comprovantes_ponto", punchId)).catch(() => {});
            }
          }
        }
      });
    }
  };

  // Formatação de Horas no formato HH:MM:SS ou HH:MM para os boxes do topo
  const formatarHorasExtensoComSegundos = (minutosTotal: number): string => {
    const abs = Math.abs(Math.round(minutosTotal));
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`;
  };

  // Salvar novo Atestado Médico diretamente da Folha Visual
  const handleSalvarNovoAtestado = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colaboradorAtual) return;

    const idAtestado = `SOLIC_ATEST_${Date.now()}`;
    const diasQtd = Math.max(1, parseInt(String(atestadoQtdDias), 10) || 1);

    const novoAtestado = {
      id: idAtestado,
      colaboradorId: colaboradorAtual.id,
      colaboradorNome: colaboradorAtual.nome,
      tipo: "Atestado Médico" as const,
      dataOcorrencia: atestadoDataInicio, // YYYY-MM-DD ou DD/MM/YYYY
      descricao: `Atestado Médico: ${atestadoCidMotivo || "Consulta / Afastamento Legal CLT Art. 473"}`,
      status: "Aprovado" as const,
      dataSolicitacao: new Date().toLocaleDateString("pt-BR"),
      horarioSugerido: "08:00",
      campoAfetado: "entrada1" as const,
      diasAfastamento: diasQtd,
      tipoAtestado: atestadoTipo,
      cid: atestadoCidMotivo || undefined,
    };

    // 1. Salva no Firestore solicitacoes_ajustes
    try {
      await setDoc(doc(db, "solicitacoes_ajustes", idAtestado), cleanForFirestore(novoAtestado));
    } catch (err) {
      console.warn("Erro ao salvar atestado no Firestore:", err);
    }

    // 2. Salva no servidor local para persistência em disco
    try {
      await fetch("/api/solicitacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(novoAtestado),
      });
    } catch (e) {}

    setModalAtestadoAberta(false);
    setAtestadoCidMotivo("");
  };

  // Converter string "HH:MM" (ex: "02:30") em minutos válidos
  const parseDuracaoHorasAbono = (valor: string): number => {
    const limpo = String(valor || "").trim();
    if (!limpo) return 0;
    if (limpo.includes(":")) {
      const [hStr, mStr] = limpo.split(":");
      const h = Math.max(0, parseInt(hStr, 10) || 0);
      const m = Math.max(0, Math.min(59, parseInt(mStr, 10) || 0));
      return h * 60 + m;
    }
    const num = parseFloat(limpo.replace(",", "."));
    return Number.isFinite(num) && num > 0 ? Math.round(num * 60) : 0;
  };

  // Salvar novo Abono (Dias Integrais ou Horas Específicas) com Motivo obrigatório
  const handleSalvarNovoAbono = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colaboradorAtual) return;

    const motivoLimpo = abonoMotivo.trim();
    if (!motivoLimpo) {
      if (onShowToast) {
        onShowToast("erro", "Motivo obrigatório", "Informe o motivo do abono para que apareça na folha.");
      }
      return;
    }

    const ehHoras = abonoModo === "horas";
    const minsAbono = ehHoras ? parseDuracaoHorasAbono(abonoHorasStr) : 0;
    if (ehHoras && minsAbono <= 0) {
      if (onShowToast) {
        onShowToast("erro", "Horas inválidas", "Informe uma duração válida no formato HH:MM (ex: 02:00).");
      }
      return;
    }

    const idAbono = `SOLIC_ABONO_${Date.now()}`;
    const diasQtd = ehHoras ? 1 : Math.max(1, parseInt(String(abonoQtdDias), 10) || 1);

    const novoAbono = {
      id: idAbono,
      colaboradorId: colaboradorAtual.id,
      colaboradorNome: colaboradorAtual.nome,
      colaboradorCargo: colaboradorAtual.cargo,
      tipo: ehHoras ? ("Abono de Horas" as const) : ("Abono de Dia" as const),
      tipoAtestado: ehHoras ? ("parcial" as const) : ("integral" as const),
      dataOcorrencia: abonoDataInicio,
      diasAfastamento: diasQtd,
      minutosAbono: ehHoras ? minsAbono : undefined,
      motivoAbono: motivoLimpo,
      descricao: ehHoras
        ? `Abono (${minutosParaHora(minsAbono)}): ${motivoLimpo}`
        : `Abono: ${motivoLimpo}`,
      descricaoJustificativa: motivoLimpo,
      status: "Abonado" as const,
      dataSolicitacao: new Date().toLocaleDateString("pt-BR"),
    };

    try {
      await setDoc(doc(db, "solicitacoes_ajustes", idAbono), cleanForFirestore(novoAbono));
    } catch (err) {
      console.warn("Erro ao salvar abono no Firestore:", err);
    }

    try {
      await fetch("/api/solicitacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(novoAbono),
      });
    } catch {}

    setModalAbonoAberta(false);
    setAbonoMotivo("");
    setAbonoQtdDias(1);

    if (onShowToast) {
      onShowToast(
        "sucesso",
        ehHoras ? "Horas Abonadas" : "Dia(s) Abonado(s)",
        ehHoras
          ? `${minutosParaHora(minsAbono)} abonadas — ${motivoLimpo}`
          : `${diasQtd} ${diasQtd === 1 ? "dia abonado" : "dias abonados"} — ${motivoLimpo}`,
        {
          rotulo: "Desfazer",
          onClick: async () => {
            await deleteDoc(doc(db, "solicitacoes_ajustes", idAbono)).catch(() => {});
          },
        }
      );
    }
  };

  // Aplicar abono rápido direto do modal de edição do dia
  const handleAbonoRapidoDia = async (modo: "dias" | "horas") => {
    if (!diaEditando || !colaboradorAtual) return;
    const motivoLimpo = diaAbonoMotivoRapido.trim();
    if (!motivoLimpo) {
      if (onShowToast) {
        onShowToast("erro", "Motivo obrigatório", "Digite o motivo do abono antes de aplicar.");
      }
      return;
    }

    const ehHoras = modo === "horas";
    const minsAbono = ehHoras ? parseDuracaoHorasAbono(diaAbonoHorasRapido) : 0;
    if (ehHoras && minsAbono <= 0) {
      if (onShowToast) {
        onShowToast("erro", "Horas inválidas", "Informe uma duração válida no formato HH:MM (ex: 02:00).");
      }
      return;
    }

    const dataStr = `${String(diaEditando.dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}`;
    const idAbono = `SOLIC_ABONO_${diaEditando.dia}_${colaboradorAtual.id}_${Date.now()}`;
    const novoAbono = {
      id: idAbono,
      colaboradorId: colaboradorAtual.id,
      colaboradorNome: colaboradorAtual.nome,
      colaboradorCargo: colaboradorAtual.cargo,
      tipo: ehHoras ? ("Abono de Horas" as const) : ("Abono de Dia" as const),
      tipoAtestado: ehHoras ? ("parcial" as const) : ("integral" as const),
      dataOcorrencia: dataStr,
      diasAfastamento: 1,
      minutosAbono: ehHoras ? minsAbono : undefined,
      motivoAbono: motivoLimpo,
      descricao: ehHoras
        ? `Abono (${minutosParaHora(minsAbono)}): ${motivoLimpo}`
        : `Abono: ${motivoLimpo}`,
      descricaoJustificativa: motivoLimpo,
      status: "Abonado" as const,
      dataSolicitacao: new Date().toLocaleDateString("pt-BR"),
    };

    try {
      await setDoc(doc(db, "solicitacoes_ajustes", idAbono), cleanForFirestore(novoAbono));
    } catch {}
    try {
      await fetch("/api/solicitacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(novoAbono),
      });
    } catch {}

    setDiaAbonoMotivoRapido("");
    setModalEdicaoAberta(false);
    setDiaEditando(null);

    if (onShowToast) {
      onShowToast(
        "sucesso",
        ehHoras ? "Horas Abonadas" : "Dia Abonado",
        ehHoras
          ? `Dia ${dataStr}: ${minutosParaHora(minsAbono)} abonadas (${motivoLimpo}).`
          : `Dia ${dataStr} abonado integralmente (${motivoLimpo}).`,
        {
          rotulo: "Desfazer",
          onClick: async () => {
            await deleteDoc(doc(db, "solicitacoes_ajustes", idAbono)).catch(() => {});
          },
        }
      );
    }
  };

  // Alternar rapidamente status de atestado direto na edição do dia
  const handleToggleAtestadoDia = (tipoAtestado: "dia" | "parcial" | "nenhum") => {
    if (!diaEditando || !colaboradorAtual) return;

    if (tipoAtestado === "dia") {
      const diaAtualizado: BatidaDia = {
        ...diaEditando,
        observacao: "Atestado Médico (Dia Integral Abonado)",
        entrada1: "",
        saida1: "",
        entrada2: "",
        saida2: "",
        entrada3: "",
        saida3: "",
        minutosTrabalhados: 0,
        minutosBancoCredito: 0,
        minutosBancoDebito: 0,
      };
      setDiaEditando(diaAtualizado);

      // Registra também nas solicitações/ajustes
      const dataStr = `${String(diaEditando.dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}`;
      const novoAtest = {
        id: `ATEST_DIA_${diaEditando.dia}_${colaboradorAtual.id}_${Date.now()}`,
        colaboradorId: colaboradorAtual.id,
        colaboradorNome: colaboradorAtual.nome,
        tipo: "Atestado Médico" as const,
        dataOcorrencia: dataStr,
        descricao: "Atestado Médico (Dia Integral Abonado) lançado na folha visual",
        status: "Aprovado" as const,
        dataSolicitacao: new Date().toLocaleDateString("pt-BR"),
        horarioSugerido: "08:00",
        campoAfetado: "entrada1" as const,
        diasAfastamento: 1,
      };

      setDoc(doc(db, "solicitacoes_ajustes", novoAtest.id), cleanForFirestore(novoAtest)).catch(() => {});
      fetch("/api/solicitacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(novoAtest),
      }).catch(() => {});

      setModalEdicaoAberta(false);
      setDiaEditando(null);

      if (onShowToast) {
        onShowToast("sucesso", "Atestado Lançado", `Dia ${diaEditando.dia} abonado com sucesso.`, {
          rotulo: "Desfazer",
          onClick: async () => {
             await deleteDoc(doc(db, "solicitacoes_ajustes", novoAtest.id)).catch(() => {});
          }
        });
      }
    } else if (tipoAtestado === "parcial") {
      const dataStr = `${String(diaEditando.dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}`;
      const novoAtest = {
        id: `ATEST_PARC_${diaEditando.dia}_${colaboradorAtual.id}_${Date.now()}`,
        colaboradorId: colaboradorAtual.id,
        colaboradorNome: colaboradorAtual.nome,
        tipo: "Atestado Parcial" as const,
        dataOcorrencia: dataStr,
        descricao: "Declaração de Comparecimento / Atestado Parcial",
        status: "Aprovado" as const,
        dataSolicitacao: new Date().toLocaleDateString("pt-BR"),
        horarioSugerido: "08:00",
        campoAfetado: "entrada1" as const,
        diasAfastamento: 1,
      };

      setDoc(doc(db, "solicitacoes_ajustes", novoAtest.id), cleanForFirestore(novoAtest)).catch(() => {});
      fetch("/api/solicitacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(novoAtest),
      }).catch(() => {});

      setModalEdicaoAberta(false);
      setDiaEditando(null);

      if (onShowToast) {
        onShowToast("sucesso", "Atestado Parcial", `Horas do dia ${diaEditando.dia} justificadas.`, {
          rotulo: "Desfazer",
          onClick: async () => {
             await deleteDoc(doc(db, "solicitacoes_ajustes", novoAtest.id)).catch(() => {});
          }
        });
      }
    } else {
      // Remover atestado ou abono deste dia: Deleta da coleção de solicitações
      const dataStr = `${String(diaEditando.dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}`;

      const aDeletar = solicitacoes.filter((s) => {
        if (s.colaboradorId !== colaboradorAtual.id) return false;
        const tipoLower = String(s.tipo || "").toLowerCase();
        if (!tipoLower.includes("atestado") && !tipoLower.includes("abono")) return false;
        const dataNorm = normalizarDataParaDDMMYYYY(s.dataOcorrencia || "");
        if (dataNorm === dataStr) return true;
        const p = dataNorm.split("/");
        if (p.length !== 3) return false;
        const diaIni = parseInt(p[0], 10);
        const mesS = parseInt(p[1], 10);
        const anoS = parseInt(p[2], 10);
        if (mesS !== mes || anoS !== ano) return false;
        const qtd = tipoLower.includes("parcial") || tipoLower.includes("hora") || s.tipoAtestado === "parcial" ? 1 : Math.max(1, Number(s.diasAfastamento) || 1);
        return diaEditando.dia >= diaIni && diaEditando.dia < diaIni + qtd;
      });

      for (const s of aDeletar) {
        deleteDoc(doc(db, "solicitacoes_ajustes", s.id)).catch(console.warn);
      }

      setModalEdicaoAberta(false);
      setDiaEditando(null);

      if (onShowToast) {
        onShowToast("sucesso", "Horários Reabertos", `O abono do dia ${diaEditando.dia} foi removido.`, {
          rotulo: "Desfazer",
          onClick: async () => {
             for (const s of aDeletar) {
               await setDoc(doc(db, "solicitacoes_ajustes", s.id), cleanForFirestore(s)).catch(() => {});
             }
          }
        });
      }
    }
  };

  // Cálculo individual do dia para colunas TOTAL e EXTRAS obedecendo os critérios gerais da empresa
  const calcularValoresLinha = (d: BatidaDia) => {
    const obs = (d.observacao || "").toLowerCase();
    const ehFerias = obs.includes("férias") || obs.includes("ferias");
    const ehAtestadoLegado = !ehFerias && (obs.includes("atestado") || obs.includes("médico"));
    const ehAbonoHoras =
      !ehFerias &&
      (d.tipoAbono === "horas" ||
        (d.minutosAbono || 0) > 0 ||
        (ehAtestadoLegado && obs.includes("parcial")) ||
        obs.includes("horas abonadas") ||
        obs.includes("abono ("));
    const ehAbonoIntegral =
      !ehFerias &&
      !ehAbonoHoras &&
      (d.tipoAbono === "integral" ||
        ehAtestadoLegado ||
        obs.includes("dia abonado") ||
        obs.includes("abono:"));
    const ehAtestado = ehAbonoIntegral || ehAbonoHoras;
    const ehAtestadoParcial = ehAbonoHoras;
    const ehAbonoPuro = !ehAtestadoLegado && (Boolean(d.tipoAbono) || obs.includes("abono") || obs.includes("abonad"));

    if (ehFerias) {
      return {
        totalStr: "Férias",
        extrasStr: "-",
        extrasNegativo: false,
        ehFerias: true,
        ehAtestado: false,
        ehAtestadoParcial: false,
        ehAbonoPuro: false,
        ehFalta: false,
        tagsCriterios: [] as { texto: string; cor: "bh" | "he50" | "he100" | "deb" | "not" }[],
        resumoCompacto: "Férias Programadas (Não computado)",
      };
    }

    const durManha = calcularDuracaoMinutos(d.entrada1, d.saida1);
    const durTarde = calcularDuracaoMinutos(d.entrada2, d.saida2);
    const durNoite = (d.entrada3 && d.saida3) ? calcularDuracaoMinutos(d.entrada3, d.saida3) : 0;
    const totalMin = d.minutosTrabalhados !== undefined ? d.minutosTrabalhados : durManha + durTarde + durNoite;

    const bhCred = d.minutosBancoCredito || 0;
    const bhDeb = d.minutosBancoDebito || 0;
    const he50 = d.minutosHE50 || 0;
    const he100 = d.minutosHE100 || 0;
    const almocoSuprimido = d.minutosAlmocoSuprimido || 0;
    const noturno = d.minutosNoturnos || 0;
    const extrasPositivasMin = bhCred + he50 + he100;

    // Monta etiquetas resumidas das rubricas aplicadas pelos critérios da empresa
    const tagsCriterios: { texto: string; cor: "bh" | "he50" | "he100" | "deb" | "not" }[] = [];
    if (bhCred > 0) tagsCriterios.push({ texto: `BH +${minutosParaHora(bhCred)}`, cor: "bh" });
    if (he50 > 0) {
      tagsCriterios.push({
        texto: almocoSuprimido > 0 && almocoSuprimido === he50
          ? `50% ${minutosParaHora(he50)} (Alm)`
          : `50% ${minutosParaHora(he50)}`,
        cor: "he50",
      });
    }
    if (he100 > 0) tagsCriterios.push({ texto: `100% ${minutosParaHora(he100)}`, cor: "he100" });
    if (bhDeb > 0 && extrasPositivasMin === 0) {
      tagsCriterios.push({ texto: totalMin === 0 ? "Falta BH" : "Déb. BH", cor: "deb" });
    }
    if (noturno > 0) tagsCriterios.push({ texto: `Not ${minutosParaHora(noturno)}`, cor: "not" });

    if (ehAtestado) {
      const extrasTexto =
        extrasPositivasMin > 0
          ? `+${minutosParaHora(extrasPositivasMin)}`
          : bhDeb > 0
          ? `-${minutosParaHora(bhDeb)}`
          : "00:00";
      return {
        totalStr: ehAtestadoParcial && totalMin > 0 ? minutosParaHora(totalMin) : "Abonado",
        extrasStr: extrasTexto,
        extrasNegativo: extrasPositivasMin === 0 && bhDeb > 0,
        ehFerias: false,
        ehAtestado: true,
        ehAtestadoParcial,
        ehAbonoPuro,
        ehFalta: false,
        tagsCriterios,
        resumoCompacto: tagsCriterios.map((t) => t.texto).join(" | "),
      };
    }

    const ehFalta = totalMin === 0 && bhDeb > 0;

    let extrasStr = "";
    let extrasNegativo = false;
    if (extrasPositivasMin > 0) {
      extrasStr = `+${minutosParaHora(extrasPositivasMin)}`;
    } else if (bhDeb > 0) {
      extrasStr = `-${minutosParaHora(bhDeb)}`;
      extrasNegativo = true;
    } else if (totalMin > 0) {
      extrasStr = "00:00";
    }

    return {
      totalStr: totalMin > 0 ? minutosParaHora(totalMin) : (ehFalta ? "Falta" : (d.ehFeriado ? "Feriado" : "")),
      extrasStr,
      extrasNegativo,
      ehFerias: false,
      ehAtestado: false,
      ehAtestadoParcial: false,
      ehAbonoPuro: false,
      ehFalta,
      tagsCriterios,
      resumoCompacto: tagsCriterios.map((t) => t.texto).join(" | "),
    };
  };

  // Total de horas trabalhadas no mês formatado como na imagem: "16:43:00"
  const totalHorasTrabalhadasTop = formatarHorasExtensoComSegundos(resumoMes.totalHorasTrabalhadasMinutos);
  // Total de extras/banco do mês (Banco Crédito + HE 50% + HE 100%) segundo critérios gerais da empresa
  const totalExtrasPositivasMesMinutos =
    (resumoMes.bancoCreditosMesMinutos || 0) +
    (resumoMes.totalHE50Minutos || 0) +
    (resumoMes.totalHE100Minutos || 0);
  const totalExtrasTop = formatarHorasExtensoComSegundos(totalExtrasPositivasMesMinutos);

  // Nome do mês por extenso em português
  const nomesMeses = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
  ];
  const nomeMesExtenso = nomesMeses[mes - 1] || "Mês";

  // Exportar para PDF exatamente com o visual da folha
  const handleExportarPDF = () => {
    const docPdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
    });

    docPdf.setFont("helvetica", "bold");
    docPdf.setFontSize(16);
    docPdf.text(`Folha de ponto | Mês de ${nomeMesExtenso} de ${ano}`, 105, 18, { align: "center" });

    docPdf.setFont("helvetica", "normal");
    docPdf.setFontSize(11);
    docPdf.text(`Funcionário: ${colaboradorAtual?.nome || "___________________________"}`, 14, 28);
    docPdf.text(`Cargo: ${colaboradorAtual?.cargo || "Operações"}`, 14, 34);

    // Sumários do topo
    docPdf.setFillColor(217, 232, 245); // light blue
    docPdf.rect(130, 24, 32, 8, "F");
    docPdf.rect(130, 24, 32, 8, "S");
    docPdf.setFont("helvetica", "bold");
    docPdf.setFontSize(9);
    docPdf.text(totalHorasTrabalhadasTop, 146, 29.5, { align: "center" });

    docPdf.setFillColor(252, 239, 210); // peach
    docPdf.rect(164, 24, 32, 8, "F");
    docPdf.rect(164, 24, 32, 8, "S");
    docPdf.text(totalExtrasTop, 180, 29.5, { align: "center" });

    // Tabela simples desenhada
    let y = 42;
    const colWidths = [24, 18, 18, 18, 18, 18, 18, 25, 25];

    // Cabeçalho
    docPdf.setFillColor(226, 177, 68); // Amber gold #e2b144
    docPdf.rect(14, y, 24 + 18 * 6, 8, "F");
    docPdf.setFontSize(8);
    docPdf.setFont("helvetica", "bold");
    docPdf.text("DATA", 26, y + 5.5, { align: "center" });
    docPdf.text("MANHÃ", 50, y + 5.5, { align: "center" });
    docPdf.text("TARDE", 86, y + 5.5, { align: "center" });
    docPdf.text("NOITE", 122, y + 5.5, { align: "center" });

    docPdf.setFillColor(217, 232, 245);
    docPdf.rect(14 + 24 + 18 * 6, y, 25, 8, "F");
    docPdf.text("TOTAL", 14 + 24 + 18 * 6 + 12.5, y + 5.5, { align: "center" });

    docPdf.setFillColor(252, 239, 210);
    docPdf.rect(14 + 24 + 18 * 6 + 25, y, 25, 8, "F");
    docPdf.text("EXTRAS", 14 + 24 + 18 * 6 + 25 + 12.5, y + 5.5, { align: "center" });

    y += 8;

    // Subcabeçalho
    docPdf.setFillColor(255, 255, 255);
    docPdf.setFontSize(7);
    docPdf.text("Data", 26, y + 4.5, { align: "center" });
    docPdf.text("Ent.", 42, y + 4.5, { align: "center" });
    docPdf.text("Saí.", 60, y + 4.5, { align: "center" });
    docPdf.text("Ent.", 78, y + 4.5, { align: "center" });
    docPdf.text("Saí.", 96, y + 4.5, { align: "center" });
    docPdf.text("Ent.", 114, y + 4.5, { align: "center" });
    docPdf.text("Saí.", 132, y + 4.5, { align: "center" });
    docPdf.text("Horas", 149.5, y + 4.5, { align: "center" });
    docPdf.text("Banco/HE", 174.5, y + 4.5, { align: "center" });
    y += 6;

    // Linhas (usando resumoMes.dias já apurado com os critérios gerais da empresa)
    const diasParaRender = resumoMes.dias.length > 0 ? resumoMes.dias : diasFolha;
    diasParaRender.forEach((d) => {
      if (y > 275) {
        docPdf.addPage();
        y = 15;
      }

      const { totalStr, extrasStr, extrasNegativo, ehFerias, ehAtestado, ehAtestadoParcial, ehAbonoPuro, resumoCompacto } = calcularValoresLinha(d);
      const dataStr = `${String(d.dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}`;

      docPdf.setFont("helvetica", "normal");
      docPdf.setTextColor(0, 0, 0);
      docPdf.setFontSize(7.5);
      docPdf.text(dataStr, 26, y + 4, { align: "center" });

      if (ehFerias) {
        docPdf.setFont("helvetica", "bold");
        docPdf.setTextColor(2, 132, 199);
        docPdf.text("Férias Programadas — Não Computado na Folha", 86, y + 4, { align: "center" });
        docPdf.setTextColor(0, 0, 0);
      } else if (ehAtestado && !ehAtestadoParcial && !d.entrada1 && !d.saida1 && !d.entrada2 && !d.saida2) {
        docPdf.setFont("helvetica", "bold");
        docPdf.setTextColor(5, 150, 105);
        const labelIntegral = d.motivoAbono
          ? `${ehAbonoPuro ? "Abonado" : "Atestado"}: ${d.motivoAbono}`
          : ehAbonoPuro
          ? "Dia Abonado Integralmente"
          : "Atestado Médico - Dia Abonado Integralmente";
        docPdf.text(labelIntegral.slice(0, 58), 86, y + 4, { align: "center" });
        docPdf.setTextColor(0, 0, 0);
      } else {
        docPdf.text(d.entrada1 || "-", 42, y + 4, { align: "center" });
        docPdf.text(d.saida1 || "-", 60, y + 4, { align: "center" });
        docPdf.text(d.entrada2 || "-", 78, y + 4, { align: "center" });
        docPdf.text(d.saida2 || "-", 96, y + 4, { align: "center" });
        docPdf.text(d.entrada3 || "-", 114, y + 4, { align: "center" });
        docPdf.text(d.saida3 || "-", 132, y + 4, { align: "center" });
      }

      docPdf.setFont("helvetica", "bold");
      docPdf.setTextColor(0, 0, 0);
      docPdf.text(totalStr || "-", 149.5, y + 4, { align: "center" });

      if (extrasNegativo) {
        docPdf.setTextColor(190, 18, 60);
      } else if (extrasStr.startsWith("+")) {
        docPdf.setTextColor(5, 120, 85);
      }
      const extrasPdfTexto = resumoCompacto && extrasStr
        ? `${extrasStr}`
        : (extrasStr || "-");
      docPdf.text(extrasPdfTexto, 174.5, y + 4, { align: "center" });
      docPdf.setTextColor(0, 0, 0);

      // Se houver abono parcial (horas) com motivo, imprime linha explicativa logo abaixo
      if (ehAtestadoParcial && (d.motivoAbono || (d.minutosAbono || 0) > 0)) {
        y += 5;
        docPdf.setFont("helvetica", "italic");
        docPdf.setFontSize(6.8);
        docPdf.setTextColor(4, 120, 87);
        const durTxt = (d.minutosAbono || 0) > 0 ? `${minutosParaHora(d.minutosAbono || 0)}` : "parcial";
        const linhaMotivo = `Abono (${durTxt})${d.motivoAbono ? ` — Motivo: ${d.motivoAbono}` : ""}`;
        docPdf.text(linhaMotivo.slice(0, 105), 36, y + 3.2);
        docPdf.setTextColor(0, 0, 0);
        docPdf.setDrawColor(200, 200, 200);
        docPdf.line(14, y + 4.5, 196, y + 4.5);
        y += 5;
      } else {
        docPdf.setDrawColor(200, 200, 200);
        docPdf.line(14, y + 5.5, 196, y + 5.5);
        y += 6;
      }
    });

    docPdf.save(`Folha_Ponto_${colaboradorAtual?.nome?.replace(/\s+/g, "_")}_${mes}_${ano}.pdf`);
  };

  return (
    <div className="space-y-6">
      {/* Barra de Ferramentas Superior & Controles */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        {/* Seletor de Colaborador */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-amber-400">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[10px] font-medium text-slate-400 block">
                Espelho em tempo real
              </span>
              <h2 className="text-base sm:text-lg font-bold text-white leading-tight">
                Folha de Ponto Mensal
              </h2>
            </div>
          </div>

          {userRole === "funcionario" ? (
            <div className="w-full sm:w-auto px-4 py-2 bg-slate-950 border border-amber-500/30 rounded-xl flex items-center gap-2 text-xs sm:text-sm">
              <span className="text-slate-400 font-medium">Folha Individual:</span>
              <strong className="text-amber-300 font-bold">{colaboradorAtual?.nome}</strong>
            </div>
          ) : (
            <div className="w-full sm:w-auto">
              <select
                value={colabId}
                onChange={(e) => setColabId(e.target.value)}
                className="w-full sm:w-64 bg-slate-950 border border-slate-700 hover:border-amber-500 text-white font-medium text-xs sm:text-sm rounded-xl px-3 py-2.5 transition-colors focus:outline-none focus:border-amber-500"
              >
                {colaboradores.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome} ({c.cargo})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Controles de Mês, Ano e Status Ao Vivo */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Seletor de Mês e Ano */}
          <div className="inline-flex items-center bg-slate-950 border border-slate-700 rounded-xl p-1 text-xs">
            <button
              type="button"
              onClick={() => {
                if (mes === 1) {
                  setMes(12);
                  setAno(ano - 1);
                } else {
                  setMes(mes - 1);
                }
              }}
              className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-300 hover:text-white transition-colors cursor-pointer"
              title="Mês Anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 font-bold text-white min-w-28 text-center">
              {nomeMesExtenso} / {ano}
            </span>
            <button
              type="button"
              onClick={() => {
                if (mes === 12) {
                  setMes(1);
                  setAno(ano + 1);
                } else {
                  setMes(mes + 1);
                }
              }}
              className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-300 hover:text-white transition-colors cursor-pointer"
              title="Próximo Mês"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Indicador discreto de sincronização em tempo real */}
          <div className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-medium px-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            <span>Ao vivo</span>
            {ultimoRegistroTempoReal && (
              <span className="text-[11px] text-slate-400 font-mono">· {ultimoRegistroTempoReal}</span>
            )}
          </div>

          {userRole !== "funcionario" && (
            <>
              {/* Botão Abonar Dias ou Horas com Motivo */}
              <button
                type="button"
                onClick={() => {
                  const padMes = String(mes).padStart(2, "0");
                  const hoje = new Date();
                  const diaPadrao = hoje.getFullYear() === ano && hoje.getMonth() + 1 === mes ? String(hoje.getDate()).padStart(2, "0") : "01";
                  setAbonoDataInicio(`${ano}-${padMes}-${diaPadrao}`);
                  setModalAbonoAberta(true);
                }}
                className="px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                title="Abonar dias inteiros ou horas específicas informando o motivo para aparecer na folha"
              >
                <CalendarCheck className="w-3.5 h-3.5" />
                <span>+ Abonar</span>
              </button>

              {/* Botão Lançar Atestado Médico */}
              <button
                type="button"
                onClick={() => setModalAtestadoAberta(true)}
                className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                title="Lançar atestado médico para abonar dias deste colaborador sem descontar no banco de horas"
              >
                <HeartPulse className="w-3.5 h-3.5" />
                <span>+ Lançar Atestado</span>
              </button>

              {onAbrirModalFerias && colaboradorAtual && (
                <button
                  type="button"
                  onClick={() => onAbrirModalFerias(colaboradorAtual.id)}
                  className="px-3 py-2 rounded-xl bg-sky-600/20 hover:bg-sky-600 text-sky-300 hover:text-white border border-sky-500/30 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                  title="Programar período de férias para não computar na folha de ponto"
                >
                  <Palmtree className="w-3.5 h-3.5" />
                  <span>+ Programar Férias</span>
                </button>
              )}

              {onAbrirModalAlterarEscala && colaboradorAtual && (
                <button
                  type="button"
                  onClick={() => onAbrirModalAlterarEscala(colaboradorAtual.id)}
                  className="px-3 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white border border-amber-500/30 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                  title="Alterar escala deste colaborador a partir de uma data específica"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>Mudar Escala</span>
                </button>
              )}

              {/* Botão Zerar Folha */}
              <button
                type="button"
                onClick={handleZerarBatidasMes}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-950/40 text-slate-400 hover:text-rose-300 border border-slate-700 hover:border-rose-500/30 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
                title="Zerar e limpar todas as batidas deste mês"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Zerar Folha</span>
              </button>
            </>
          )}

          {/* Botão Imprimir */}
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
            title="Imprimir folha"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Imprimir</span>
          </button>

          {/* Botão Exportar PDF */}
          <button
            type="button"
            onClick={handleExportarPDF}
            className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-md shadow-sky-600/30 transition-all flex items-center gap-1.5 cursor-pointer"
            title="Baixar em formato PDF"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar PDF</span>
          </button>
        </div>
      </div>

      {/* PAINEL VISUAL - REPRODUÇÃO EXATA DA IMAGEM ENVIADA */}
      <div className="bg-white text-black p-4 sm:p-8 rounded-3xl shadow-2xl border border-gray-300 print:m-0 print:p-0 print:border-none print:shadow-none overflow-x-auto">
        <div className="min-w-[760px] max-w-4xl mx-auto space-y-4">
          {/* TÍTULO PRINCIPAL (Centralizado e idêntico à imagem) */}
          <div className="text-center pt-2">
            <h1 className="text-xl sm:text-2xl font-black text-black tracking-tight font-sans">
              Folha de ponto | Mês de {ano === 2025 ? `${nomeMesExtenso} de 2025` : `${nomeMesExtenso} de ${ano}`}
            </h1>
          </div>

          {/* LINHA DO FUNCIONÁRIO E BOXES DE TOTAL/EXTRAS NO TOPO DIREITO */}
          <div className="flex items-end justify-between gap-4 pt-1 pb-1">
            {/* Funcionário sublinhado à esquerda */}
            <div className="flex-1 flex items-baseline gap-2">
              <span className="text-sm font-black text-black shrink-0">Funcionário:</span>
              <div className="flex-1 border-b-2 border-black pb-0.5 px-2">
                <span className="text-sm sm:text-base font-bold text-gray-900">
                  {colaboradorAtual?.nome || "_____________________________________"}
                </span>
                <span className="text-xs text-gray-600 ml-2">
                  ({colaboradorAtual?.cargo || "Assistente"})
                </span>
              </div>
            </div>

            {/* Boxes de resumo acima das colunas TOTAL e EXTRAS */}
            <div className="flex items-center gap-0 shrink-0">
              {/* Box Azul: TOTAL DE HORAS */}
              <div
                className="w-24 sm:w-28 py-1 px-2 border-2 border-black text-center font-bold text-xs sm:text-sm bg-[#D9E8F5] text-black shadow-inner"
                title="Total de Horas Trabalhadas no Mês"
              >
                {totalHorasTrabalhadasTop}
              </div>

              {/* Box Pêssego: EXTRAS / BANCO */}
              <div
                className="w-28 sm:w-32 py-1 px-2 border-2 border-l-0 border-black text-center font-bold text-xs sm:text-sm bg-[#FCEFD2] text-black shadow-inner"
                title={`Banco Créd: +${minutosParaHora(resumoMes.bancoCreditosMesMinutos)} | HE 50%: ${minutosParaHora(resumoMes.totalHE50Minutos)} | HE 100%: ${minutosParaHora(resumoMes.totalHE100Minutos)}`}
              >
                {totalExtrasTop}
              </div>
            </div>
          </div>

          {/* FAIXA COMPACTA DE CRITÉRIOS APLICADOS NO MÊS */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-gray-100 border border-gray-300 text-[11px] font-medium text-gray-800">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                <strong>Banco Créd:</strong>{" "}
                <span className="text-emerald-800 font-bold">+{minutosParaHora(resumoMes.bancoCreditosMesMinutos || 0)}</span>
              </span>
              <span>
                <strong>Banco Déb:</strong>{" "}
                <span className="text-rose-700 font-bold">-{minutosParaHora(resumoMes.bancoDebitosMesMinutos || 0)}</span>
              </span>
              <span>
                <strong>HE 50%:</strong>{" "}
                <span className="text-sky-800 font-bold">{minutosParaHora(resumoMes.totalHE50Minutos || 0)}</span>
              </span>
              <span>
                <strong>HE 100%:</strong>{" "}
                <span className="text-amber-800 font-bold">{minutosParaHora(resumoMes.totalHE100Minutos || 0)}</span>
              </span>
              {(resumoMes.totalAdicionalNoturnoMinutos || 0) > 0 && (
                <span>
                  <strong>Noturno:</strong>{" "}
                  <span className="text-sky-800 font-bold">{minutosParaHora(resumoMes.totalAdicionalNoturnoMinutos || 0)}</span>
                </span>
              )}
              {(resumoMes.diasFerias || 0) > 0 && (
                <span>
                  <strong>Férias:</strong>{" "}
                  <span className="text-sky-800 font-bold">
                    {resumoMes.diasFerias} {resumoMes.diasFerias === 1 ? "dia" : "dias"} (Não computado)
                  </span>
                </span>
              )}
              {((resumoMes.diasAbonados || 0) > 0 || (resumoMes.totalMinutosAbonados || 0) > 0) && (
                <span>
                  <strong>Abonos:</strong>{" "}
                  <span className="text-emerald-800 font-bold">
                    {(resumoMes.diasAbonados || 0) > 0
                      ? `${resumoMes.diasAbonados} ${resumoMes.diasAbonados === 1 ? "dia" : "dias"}`
                      : ""}
                    {(resumoMes.diasAbonados || 0) > 0 && (resumoMes.totalMinutosAbonados || 0) > 0 ? " + " : ""}
                    {(resumoMes.totalMinutosAbonados || 0) > 0
                      ? `${minutosParaHora(resumoMes.totalMinutosAbonados || 0)}h`
                      : ""}
                  </span>
                </span>
              )}
              {escalasAtivasNoMes.length > 1 && (
                <span className="px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 font-bold">
                  Escalas no mês:{" "}
                  {escalasAtivasNoMes
                    .map((escItem, idx) =>
                      idx === 0
                        ? escItem.nomeEscala
                        : `${escItem.nomeEscala} (a partir de ${escItem.dataInicioEfetiva})`
                    )
                    .join(" → ")}
                </span>
              )}
            </div>
            <span className="text-[10px] text-gray-600">
              Critérios: Tol. {criterios.toleranciaMinutos}m • BH máx {Math.round(criterios.limiteDiarioBancoMinutos / 60)}h/dia • Almoço mín {criterios.minimoIntervaloAlmocoMinutos}m
              {resumoMes.sabadoComoDSRAtivo && " • Sáb. DSR (100%)"}
            </span>
          </div>

          {/* TABELA PRINCIPAL DA FOLHA DE PONTO */}
          <div className="border-2 border-black rounded-none overflow-hidden">
            <table className="w-full border-collapse text-center select-none font-sans">
              <thead>
                {/* Linha 1 de Cabeçalho: Cores Dourada/Amarela #E2B144, Azul Claro #D9E8F5 e Pêssego #FCEFD2 */}
                <tr className="bg-[#E2B144] text-black border-b-2 border-black">
                  {/* DATA */}
                  <th
                    rowSpan={2}
                    className="border-r-2 border-black py-2 px-3 text-sm sm:text-base font-black tracking-wide w-28 bg-[#E2B144]"
                  >
                    Data
                  </th>

                  {/* MANHÃ */}
                  <th
                    colSpan={2}
                    className="border-r-2 border-black py-1.5 px-2 text-xs sm:text-sm font-black uppercase tracking-wider bg-[#E2B144]"
                  >
                    MANHÃ
                  </th>

                  {/* TARDE */}
                  <th
                    colSpan={2}
                    className="border-r-2 border-black py-1.5 px-2 text-xs sm:text-sm font-black uppercase tracking-wider bg-[#E2B144]"
                  >
                    TARDE
                  </th>

                  {/* NOITE */}
                  <th
                    colSpan={2}
                    className="border-r-2 border-black py-1.5 px-2 text-xs sm:text-sm font-black uppercase tracking-wider bg-[#E2B144]"
                  >
                    NOITE
                  </th>

                  {/* TOTAL (Cabeçalho da coluna) */}
                  <th
                    className="border-r-2 border-black py-1 px-2 text-xs font-black uppercase bg-[#D9E8F5] text-black w-24 sm:w-28"
                  >
                    TOTAL
                  </th>

                  {/* EXTRAS (Cabeçalho da coluna) */}
                  <th
                    className="py-1 px-2 text-xs font-black uppercase bg-[#FCEFD2] text-black w-28 sm:w-32"
                  >
                    EXTRAS
                  </th>
                </tr>

                {/* Linha 2 de Cabeçalho: Subcolunas de Entrada e Saída */}
                <tr className="bg-[#E2B144] text-black border-b-2 border-black text-xs font-black">
                  {/* MANHÃ */}
                  <th className="border-r border-black py-1 px-2 font-bold w-16 sm:w-20 bg-[#E2B144]">
                    Entrada
                  </th>
                  <th className="border-r-2 border-black py-1 px-2 font-bold w-16 sm:w-20 bg-[#E2B144]">
                    Saída
                  </th>

                  {/* TARDE */}
                  <th className="border-r border-black py-1 px-2 font-bold w-16 sm:w-20 bg-[#E2B144]">
                    Entrada
                  </th>
                  <th className="border-r-2 border-black py-1 px-2 font-bold w-16 sm:w-20 bg-[#E2B144]">
                    Saída
                  </th>

                  {/* NOITE */}
                  <th className="border-r border-black py-1 px-2 font-bold w-16 sm:w-20 bg-[#E2B144]">
                    Entrada
                  </th>
                  <th className="border-r-2 border-black py-1 px-2 font-bold w-16 sm:w-20 bg-[#E2B144]">
                    Saída
                  </th>

                  {/* Total e Extras não repetem o subcabeçalho, continuam a coluna */}
                  <th className="border-r-2 border-black py-0.5 px-2 bg-[#D9E8F5]"></th>
                  <th className="py-0.5 px-2 bg-[#FCEFD2]"></th>
                </tr>
              </thead>

              {/* CORPO DA TABELA: 1 LINHA PARA CADA DIA DO MÊS (1 a 31) */}
              <tbody className="divide-y divide-black text-xs font-medium">
                {(resumoMes.dias.length > 0 ? resumoMes.dias : diasFolha).map((d) => {
                  const {
                    totalStr,
                    extrasStr,
                    extrasNegativo,
                    ehFerias,
                    ehAtestado,
                    ehAtestadoParcial,
                    ehAbonoPuro,
                    ehFalta,
                    tagsCriterios,
                    resumoCompacto,
                  } = calcularValoresLinha(d);
                  const ehAtestadoComBatidas =
                    ehAtestado &&
                    ehAtestadoParcial &&
                    Boolean(d.entrada1 || d.saida1 || d.entrada2 || d.saida2 || d.entrada3 || d.saida3 || d.motivoAbono || (d.minutosAbono || 0) > 0);
                  const mostrarNotaAbonoHoras =
                    ehAtestadoParcial && Boolean(d.motivoAbono || (d.minutosAbono || 0) > 0);
                  const dataFormatada = `${String(d.dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}`;
                  const ehHoje =
                    new Date().getDate() === d.dia &&
                    new Date().getMonth() + 1 === mes &&
                    new Date().getFullYear() === ano;

                  const celulaEntrada1Atualizada = celulaAtualizada?.dia === d.dia && celulaAtualizada?.campo === "entrada1";
                  const celulaSaida1Atualizada = celulaAtualizada?.dia === d.dia && celulaAtualizada?.campo === "saida1";
                  const celulaEntrada2Atualizada = celulaAtualizada?.dia === d.dia && celulaAtualizada?.campo === "entrada2";
                  const celulaSaida2Atualizada = celulaAtualizada?.dia === d.dia && celulaAtualizada?.campo === "saida2";

                  return (
                    <React.Fragment key={d.dia}>
                    <tr
                      onClick={() => {
                        if (userRole === "funcionario") {
                          if (onShowToast) {
                            onShowToast(
                              "aviso",
                              "Acesso Restrito",
                              "Funcionários não podem editar batidas manualmente. Utilize a opção 'Esqueci Ponto / Justificar' no Portal de Ponto para enviar sua solicitação ao DP."
                            );
                          }
                          return;
                        }
                        setDiaEditando(d);
                        setModalEdicaoAberta(true);
                      }}
                      className={`transition-colors group ${
                        userRole !== "funcionario" ? "hover:bg-amber-50 cursor-pointer" : ""
                      } ${
                        ehFerias
                          ? "bg-sky-50/75"
                          : ehAtestado
                          ? "bg-emerald-50/60"
                          : ehHoje
                          ? "bg-emerald-50/70"
                          : ""
                      }`}
                      title={
                        userRole === "funcionario"
                          ? "Visualização de ponto (Edição manual restrita ao Administrador / DP)"
                          : ehFerias
                          ? "Período de férias programadas (Não computado na folha)"
                          : ehAtestado
                          ? "Dia abonado por atestado médico (Clique para ver/editar)"
                          : resumoCompacto
                          ? `Critérios do dia: ${resumoCompacto}`
                          : "Clique na linha para editar horários deste dia"
                      }
                    >
                      {/* COLUNA DATA */}
                      <td className="border-r-2 border-black py-1 px-2 text-center font-bold text-gray-900 whitespace-nowrap bg-gray-50/80 group-hover:bg-amber-100/50">
                        <div className="flex items-center justify-center gap-1">
                          {ehHoje && (
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-emerald-600"
                              title="Hoje"
                            ></span>
                          )}
                          <span>{dataFormatada}</span>
                        </div>
                      </td>

                      {/* SE FOR FÉRIAS OU ATESTADO INTEGRAL: EXIBE FAIXA CORRESPONENTE */}
                      {ehFerias ? (
                        <td
                          colSpan={6}
                          className="border-r-2 border-black py-1.5 px-3 bg-sky-50 text-sky-950 font-bold text-xs tracking-wide"
                        >
                          <div className="flex items-center justify-center gap-2">
                            <Palmtree className="w-4 h-4 text-sky-600 inline" />
                            <span>
                              {d.observacao || "Férias Programadas"} — Período Não Computado na Folha de Ponto
                            </span>
                          </div>
                        </td>
                      ) : ehAtestado && !ehAtestadoComBatidas ? (
                        <td
                          colSpan={6}
                          className="border-r-2 border-black py-1.5 px-3 bg-emerald-50 text-emerald-950 font-bold text-xs tracking-wide"
                        >
                          <div className="flex items-center justify-center gap-2">
                            {ehAbonoPuro ? (
                              <CalendarCheck className="w-4 h-4 text-emerald-700 inline shrink-0" />
                            ) : (
                              <HeartPulse className="w-4 h-4 text-emerald-600 inline shrink-0" />
                            )}
                            <span>
                              {ehAtestadoParcial
                                ? `Horas Abonadas${(d.minutosAbono || 0) > 0 ? ` (${minutosParaHora(d.minutosAbono || 0)})` : ""}${d.motivoAbono ? ` — Motivo: ${d.motivoAbono}` : ""}`
                                : ehAbonoPuro
                                ? `Dia Abonado${d.motivoAbono ? ` — Motivo: ${d.motivoAbono}` : " Integralmente (Sem Débito no Banco)"}`
                                : `Atestado Médico${d.motivoAbono ? ` — ${d.motivoAbono}` : " — Dia Abonado Integralmente (Sem Débito no Banco)"}`}
                            </span>
                          </div>
                        </td>
                      ) : (
                        <>
                          {/* MANHÃ - ENTRADA */}
                          <td
                            className={`border-r border-black py-1 px-2 font-mono text-center ${
                              celulaEntrada1Atualizada ? "bg-amber-100 font-semibold text-black" : ""
                            }`}
                          >
                            {d.entrada1 || ""}
                          </td>

                          {/* MANHÃ - SAÍDA */}
                          <td
                            className={`border-r-2 border-black py-1 px-2 font-mono text-center ${
                              celulaSaida1Atualizada ? "bg-amber-100 font-semibold text-black" : ""
                            }`}
                          >
                            {d.saida1 || ""}
                          </td>

                          {/* TARDE - ENTRADA */}
                          <td
                            className={`border-r border-black py-1 px-2 font-mono text-center ${
                              celulaEntrada2Atualizada ? "bg-amber-100 font-semibold text-black" : ""
                            }`}
                          >
                            {d.entrada2 || ""}
                          </td>

                          {/* TARDE - SAÍDA */}
                          <td
                            className={`border-r-2 border-black py-1 px-2 font-mono text-center ${
                              celulaSaida2Atualizada ? "bg-amber-100 font-semibold text-black" : ""
                            }`}
                          >
                            {d.saida2 || ""}
                          </td>

                          {/* NOITE - ENTRADA */}
                          <td className="border-r border-black py-1 px-2 font-mono text-center">
                            {d.entrada3 || ""}
                          </td>

                          {/* NOITE - SAÍDA */}
                          <td className="border-r-2 border-black py-1 px-2 font-mono text-center">
                            {d.saida3 || ""}
                          </td>
                        </>
                      )}

                      {/* TOTAL: COLUNA COM FUNDO AZUL SUAVE #D9E8F5 (OU VERDE SE ABONADO / AZUL CÉU SE FÉRIAS) */}
                      <td className={`border-r-2 border-black py-1 px-2 font-mono font-bold text-center ${
                        ehFerias
                          ? "bg-sky-100 text-sky-950"
                          : ehAtestado
                          ? "bg-emerald-100 text-emerald-950"
                          : ehFalta
                          ? "bg-rose-50 text-rose-700"
                          : d.ehFeriado
                          ? "bg-amber-50 text-amber-800"
                          : "bg-[#D9E8F5] text-black"
                      }`}>
                        <div className="leading-tight">
                          <div>{totalStr}</div>
                          {ehAtestadoParcial && (d.minutosAbono || 0) > 0 && (
                            <div className="text-[9px] font-sans font-bold text-emerald-800">
                              +{minutosParaHora(d.minutosAbono || 0)} abono
                            </div>
                          )}
                          {ehAtestadoParcial && !(d.minutosAbono || 0) && totalStr !== "Abonado" && (
                            <div className="text-[9px] font-sans font-bold text-emerald-800">
                              Atest. Parcial
                            </div>
                          )}
                        </div>
                      </td>

                      {/* EXTRAS: COLUNA COM FUNDO PÊSSEGO/ÂMBAR #FCEFD2 OBEDECENDO OS CRITÉRIOS GERAIS */}
                      <td className={`py-1 px-1.5 font-mono font-bold text-center ${
                        ehFerias
                          ? "bg-sky-50 text-sky-800"
                          : ehAtestado
                          ? "bg-emerald-50 text-emerald-950"
                          : extrasNegativo
                          ? "bg-rose-50 text-rose-800"
                          : "bg-[#FCEFD2] text-black"
                      }`}>
                        <div className="leading-tight">
                          <div>{extrasStr}</div>
                          {tagsCriterios.length > 0 && (
                            <div className="flex flex-wrap items-center justify-center gap-0.5 mt-0.5 font-sans">
                              {tagsCriterios.map((tag, i) => (
                                <span
                                  key={i}
                                  className={`px-1 py-0 text-[9px] leading-tight font-bold rounded border ${
                                    tag.cor === "bh"
                                      ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                                      : tag.cor === "he50"
                                      ? "bg-sky-100 text-sky-900 border-sky-300"
                                      : tag.cor === "he100"
                                      ? "bg-amber-200 text-amber-950 border-amber-400"
                                      : tag.cor === "not"
                                      ? "bg-sky-100 text-sky-900 border-sky-300"
                                      : "bg-rose-100 text-rose-900 border-rose-300"
                                  }`}
                                >
                                  {tag.texto}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                    {mostrarNotaAbonoHoras && ehAtestadoComBatidas && (
                      <tr className="bg-emerald-50/90 text-emerald-950 text-[11px]">
                        <td className="border-r-2 border-black py-0.5 px-2 text-center font-bold text-emerald-800">
                          ↳ Abono
                        </td>
                        <td colSpan={8} className="py-0.5 px-3 font-medium">
                          <span className="font-bold text-emerald-900">
                            {(d.minutosAbono || 0) > 0
                              ? `${minutosParaHora(d.minutosAbono || 0)} abonadas`
                              : "Abono parcial"}
                          </span>
                          {d.motivoAbono && (
                            <span>
                              {" "}— Motivo: <strong>{d.motivoAbono}</strong>
                            </span>
                          )}
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* RODAPÉ INFORMATIVO DA FOLHA */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-gray-500 pt-2 border-t border-gray-200">
            <div className="flex items-center gap-3">
              <span>Empresa: A&C Gestão de Ponto • Tupaciguara MG</span>
              <span>•</span>
              <span>Portaria 671 MTE</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-gray-600 font-medium">
                💡 Dica: Clique em qualquer dia para alterar horários ou abonar via atestado
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL DE EDIÇÃO RÁPIDA DE HORÁRIO POR DIA */}
      {modalEdicaoAberta && diaEditando && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-5 text-white">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Editar Batidas: Dia {String(diaEditando.dia).padStart(2, "0")}/{String(mes).padStart(2, "0")}/{ano}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Colaborador: {colaboradorAtual?.nome}
                    {(() => {
                      if (!colaboradorAtual) return null;
                      const dataDia = `${String(diaEditando.dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}`;
                      const res = resolverHorarioParaData({
                        dataStr: dataDia,
                        horarioPadrao: colaboradorAtual.horarioTrabalho,
                        escalaIdPadrao: colaboradorAtual.escalaId,
                        historicoEscalas: colaboradorAtual.historicoEscalas,
                        escalasCatalogo: escalas,
                      });
                      if (!res.horario) return null;
                      return (
                        <span className="block text-[11px] text-emerald-300 mt-0.5">
                          Escala vigente neste dia: {res.nomeEscala || "Padrão"} ({res.horario.entrada}–{res.horario.saida})
                        </span>
                      );
                    })()}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalEdicaoAberta(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* SEÇÃO RÁPIDA DE FÉRIAS OU ATESTADO MÉDICO */}
            {(diaEditando.observacao?.toLowerCase().includes("férias") ||
              diaEditando.observacao?.toLowerCase().includes("ferias")) ? (
              <div className="p-3.5 rounded-2xl bg-sky-950/60 border border-sky-500/40 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-sky-300">
                  <Palmtree className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>
                    Este dia está em <strong>{diaEditando.observacao}</strong> (não computado na folha).
                  </span>
                </div>
                {onAbrirModalFerias && colaboradorAtual && (
                  <button
                    type="button"
                    onClick={() => {
                      setModalEdicaoAberta(false);
                      onAbrirModalFerias(colaboradorAtual.id);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white transition-colors shrink-0 cursor-pointer"
                  >
                    Gerenciar Férias
                  </button>
                )}
              </div>
            ) : (diaEditando.observacao?.toLowerCase().includes("atestado") ||
              diaEditando.observacao?.toLowerCase().includes("abono") ||
              diaEditando.observacao?.toLowerCase().includes("abonado") ||
              Boolean(diaEditando.tipoAbono)) ? (
              <div className="p-3.5 rounded-2xl bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-emerald-300">
                  <CalendarCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <span className="block">
                      <strong>
                        {diaEditando.tipoAbono === "horas" || (diaEditando.minutosAbono || 0) > 0
                          ? `Horas Abonadas (${minutosParaHora(diaEditando.minutosAbono || 0)})`
                          : diaEditando.observacao || "Dia Abonado"}
                      </strong>{" "}
                      (Sem débito indevido no banco).
                    </span>
                    {diaEditando.motivoAbono && (
                      <span className="block text-[11px] text-emerald-200/90">
                        Motivo na folha: <strong>{diaEditando.motivoAbono}</strong>
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleAtestadoDia("nenhum")}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition-colors shrink-0 cursor-pointer"
                >
                  ↺ Remover Abono
                </button>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                  <CalendarCheck className="w-4 h-4" />
                  <span>Abonar Dia ou Horas com Motivo (aparece na folha):</span>
                </div>
                <div className="space-y-2">
                  <input
                    type="text"
                    placeholder="Motivo do abono (ex: Doação de sangue, Consulta, Dispensa...)"
                    value={diaAbonoMotivoRapido}
                    onChange={(e) => setDiaAbonoMotivoRapido(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleAbonoRapidoDia("dias")}
                      className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <CalendarCheck className="w-3.5 h-3.5" />
                      <span>Abonar Dia</span>
                    </button>
                    <input
                      type="text"
                      placeholder="02:00"
                      value={diaAbonoHorasRapido}
                      onChange={(e) => setDiaAbonoHorasRapido(e.target.value)}
                      className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono text-center focus:outline-none focus:border-sky-500"
                      title="Duração das horas abonadas (HH:MM)"
                    />
                    <button
                      type="button"
                      onClick={() => handleAbonoRapidoDia("horas")}
                      className="py-2 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>Abonar Horas</span>
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-800/80">
                  <span className="text-[11px] text-slate-500 shrink-0">Atalho rápido:</span>
                  <button
                    type="button"
                    onClick={() => handleToggleAtestadoDia("dia")}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Stethoscope className="w-3 h-3" /> Atestado Dia
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleAtestadoDia("parcial")}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <FileCheck2 className="w-3 h-3" /> Atestado Parcial
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleSalvarEdicaoDia} className="space-y-4">
              {/* MANHÃ */}
              <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 space-y-2">
                <div className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2">
                  <span>Turno da Manhã</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Entrada Manhã</label>
                    <input
                      type="text"
                      placeholder="08:00"
                      value={diaEditando.entrada1}
                      onChange={(e) => setDiaEditando({ ...diaEditando, entrada1: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Saída Almoço</label>
                    <input
                      type="text"
                      placeholder="12:00"
                      value={diaEditando.saida1}
                      onChange={(e) => setDiaEditando({ ...diaEditando, saida1: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* TARDE */}
              <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 space-y-2">
                <div className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2">
                  <span>Turno da Tarde</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Retorno Almoço</label>
                    <input
                      type="text"
                      placeholder="13:00"
                      value={diaEditando.entrada2}
                      onChange={(e) => setDiaEditando({ ...diaEditando, entrada2: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Saída Tarde</label>
                    <input
                      type="text"
                      placeholder="17:00"
                      value={diaEditando.saida2}
                      onChange={(e) => setDiaEditando({ ...diaEditando, saida2: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* NOITE */}
              <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 space-y-2">
                <div className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2">
                  <span>Turno da Noite (Opcional)</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Entrada Noite</label>
                    <input
                      type="text"
                      placeholder="22:00"
                      value={diaEditando.entrada3 || ""}
                      onChange={(e) => setDiaEditando({ ...diaEditando, entrada3: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Saída Noite</label>
                    <input
                      type="text"
                      placeholder="05:00"
                      value={diaEditando.saida3 || ""}
                      onChange={(e) => setDiaEditando({ ...diaEditando, saida3: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalEdicaoAberta(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-lg shadow-amber-500/20 cursor-pointer"
                >
                  Salvar Batidas
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: LANÇAR NOVO ATESTADO MÉDICO */}
      {modalAtestadoAberta && colaboradorAtual && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-5 text-white animate-fade-in">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                  <HeartPulse className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Lançar Atestado Médico (Abono CLT)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Colaborador: <strong className="text-emerald-400">{colaboradorAtual.nome}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalAtestadoAberta(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Banner de Garantia Legal (Sem desconto salarial e Sem débito de banco) */}
            <div className="p-3.5 rounded-2xl bg-emerald-950/50 border border-emerald-500/30 text-xs text-emerald-300 space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-emerald-400">
                <FileCheck2 className="w-4 h-4" />
                <span>Regra de Abono Integral Conforme CLT:</span>
              </div>
              <p className="text-[11px] leading-relaxed text-emerald-200/90">
                O período do atestado é <strong>integralmente abonado</strong>. O colaborador <strong>NÃO</strong> terá desconto salarial no dia e <strong>NÃO</strong> terá desconto/débito no saldo do banco de horas.
              </p>
            </div>

            <form onSubmit={handleSalvarNovoAtestado} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Data de Início */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Data de Início do Afastamento
                  </label>
                  <input
                    type="date"
                    value={atestadoDataInicio}
                    onChange={(e) => setAtestadoDataInicio(e.target.value)}
                    required
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {/* Quantidade de Dias */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Quantidade de Dias
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={atestadoQtdDias}
                    onChange={(e) => setAtestadoQtdDias(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    required
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono text-center focus:outline-none focus:border-emerald-500"
                  />
                  <span className="text-[10px] text-slate-400 block mt-0.5 text-center">
                    {atestadoQtdDias === 1 ? "1 dia abonado" : `${atestadoQtdDias} dias abonados consecutivos`}
                  </span>
                </div>
              </div>

              {/* Tipo de Afastamento */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Tipo de Afastamento
                </label>
                <select
                  value={atestadoTipo}
                  onChange={(e) => setAtestadoTipo(e.target.value as any)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="integral">Atestado Médico (Dia Integral Abonado - Art. 473 CLT)</option>
                  <option value="parcial">Declaração de Comparecimento / Horas (Consulta)</option>
                </select>
              </div>

              {/* CID ou Motivo Médico */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  CID ou Motivo da Justificativa (Opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ex: Consulta médica, repouso por 1 dia, CID J00..."
                  value={atestadoCidMotivo}
                  onChange={(e) => setAtestadoCidMotivo(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalAtestadoAberta(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <HeartPulse className="w-4 h-4" />
                  <span>Abonar Dia(s) na Folha</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ABONAR DIAS OU HORAS COM MOTIVO */}
      {modalAbonoAberta && colaboradorAtual && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-5 text-white animate-fade-in">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                  <CalendarCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Abonar Dias ou Horas
                  </h3>
                  <p className="text-xs text-slate-400">
                    Colaborador: <strong className="text-emerald-400">{colaboradorAtual.nome}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalAbonoAberta(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Seletor Dia(s) vs Horas */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => setAbonoModo("dias")}
                className={`py-2 px-3 rounded-lg font-semibold transition-colors cursor-pointer ${
                  abonoModo === "dias"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Dia(s) Inteiro(s)
              </button>
              <button
                type="button"
                onClick={() => setAbonoModo("horas")}
                className={`py-2 px-3 rounded-lg font-semibold transition-colors cursor-pointer ${
                  abonoModo === "horas"
                    ? "bg-sky-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Horas Específicas
              </button>
            </div>

            <form onSubmit={handleSalvarNovoAbono} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {abonoModo === "dias" ? "Data de Início" : "Data do Abono"}
                  </label>
                  <input
                    type="date"
                    value={abonoDataInicio}
                    onChange={(e) => setAbonoDataInicio(e.target.value)}
                    required
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {abonoModo === "dias" ? (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Quantidade de Dias
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={abonoQtdDias}
                      onChange={(e) => setAbonoQtdDias(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      required
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono text-center focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Duração Abonada (HH:MM)
                    </label>
                    <input
                      type="text"
                      placeholder="02:00"
                      value={abonoHorasStr}
                      onChange={(e) => setAbonoHorasStr(e.target.value)}
                      required
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono text-center focus:outline-none focus:border-sky-500"
                    />
                    <div className="flex items-center justify-center gap-1.5 mt-1.5">
                      {["00:30", "01:00", "02:00", "04:00"].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAbonoHorasStr(preset)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-mono border transition-colors cursor-pointer ${
                            abonoHorasStr === preset
                              ? "bg-sky-600/20 border-sky-500/50 text-sky-300"
                              : "bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-300">
                  Motivo do Abono (aparece na folha e no PDF) *
                </label>
                <input
                  type="text"
                  placeholder="Ex: Consulta odontológica, doação de sangue, dispensa autorizada..."
                  value={abonoMotivo}
                  onChange={(e) => setAbonoMotivo(e.target.value)}
                  required
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <div className="flex flex-wrap gap-1.5">
                  {MOTIVOS_ABONO_SUGERIDOS.map((sugestao) => (
                    <button
                      key={sugestao}
                      type="button"
                      onClick={() => setAbonoMotivo(sugestao)}
                      className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] text-slate-300 hover:text-white transition-colors cursor-pointer"
                    >
                      {sugestao}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-[11px] text-emerald-300 leading-relaxed">
                {abonoModo === "dias"
                  ? "O(s) dia(s) serão exibidos como abonados na folha com o motivo informado, sem desconto salarial nem débito no banco de horas."
                  : "As batidas registradas continuam na folha, e as horas abonadas abatem eventual débito do dia com o motivo visível logo abaixo da linha."}
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalAbonoAberta(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={`px-5 py-2.5 rounded-xl text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    abonoModo === "dias"
                      ? "bg-emerald-600 hover:bg-emerald-500"
                      : "bg-sky-600 hover:bg-sky-500"
                  }`}
                >
                  <CalendarCheck className="w-4 h-4" />
                  <span>
                    {abonoModo === "dias" ? "Abonar Dia(s) na Folha" : "Abonar Horas na Folha"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
