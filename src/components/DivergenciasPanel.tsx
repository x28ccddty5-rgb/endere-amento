import React, { useRef, useState } from "react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Divergencia, Galpao, Restricao, WarehouseSlot } from "../types";
import { getE1DivergenceSku, groupDivergences, type GroupedDivergence } from "../lib/divergenceGrouping";
import { getAuxiliarySlotIdentity, getSlotIdentityMismatch } from "../data/mockStorage";
import type { E1SkuCorrectionMetadata } from "../lib/e1SkuDivergenceCorrection";
import { AlertOctagon, Printer, FileSpreadsheet, Lock, Sparkles, Check, Trash2 } from "lucide-react";
import { canExecuteOperations, isReadOnlyRole } from "../constants/permissions";

const normalizeModuleKey = (value: unknown): string => {
  const raw = String(value ?? "").trim().toUpperCase().replace(/^[RM]/, "");
  return /^\d+$/.test(raw) ? String(Number(raw)) : raw;
};

interface DivergenciasPanelProps {
  divergencias: Divergencia[];
  slots: WarehouseSlot[];
  currentUser: any;
  operator: string;
  launchDate: string;
  onResolveDivergencia: (
    divergence: Divergencia,
    action: "sobrescrever" | "zerar",
    observacao: string
  ) => Promise<boolean>;
  onResolveE1SkuDivergencia: (
    divergence: Divergencia,
    sku: string,
    physicalBalance: number,
    physicalCountConfirmed: boolean,
    metadataForNewSlot: E1SkuCorrectionMetadata | undefined,
    observacao: string
  ) => Promise<boolean>;
  onReclassifyAuxiliaryIdentity: (
    slot: WarehouseSlot,
    targetGalpao: Galpao,
    targetRestricao: Restricao,
    observacao: string
  ) => Promise<boolean>;
  hasAccess: (level: "administrador" | "operador" | "consulta") => boolean;
  canResolveDivergences?: boolean;
  canReclassifyIdentity?: boolean;
  canExportReports?: boolean;
  requestReportExportPermission?: () => Promise<boolean>;
}

export const DivergenciasPanel: React.FC<DivergenciasPanelProps> = ({
  divergencias,
  slots,
  currentUser,
  operator,
  launchDate,
  onResolveDivergencia,
  onResolveE1SkuDivergencia,
  onReclassifyAuxiliaryIdentity,
  hasAccess,
  canResolveDivergences,
  canReclassifyIdentity,
  canExportReports = true,
  requestReportExportPermission,
}) => {
  const isReadOnly = isReadOnlyRole(currentUser?.role);
  const canResolveDivergencia = canResolveDivergences ?? canExecuteOperations(currentUser?.role);
  const canReclassifyIdentidade = canReclassifyIdentity ?? canResolveDivergencia;
  
  const [selectedDivergenciaId, setSelectedDivergenciaId] = useState<string | null>(null);
  const [resolveObservacao, setResolveObservacao] = useState<string>("");
  const [e1SkuInput, setE1SkuInput] = useState("");
  const [e1PhysicalBalanceInput, setE1PhysicalBalanceInput] = useState("");
  const [e1PhysicalCountConfirmed, setE1PhysicalCountConfirmed] = useState(false);
  const [e1NewGalpao, setE1NewGalpao] = useState<Galpao>("3");
  const [e1NewRestricao, setE1NewRestricao] = useState<Restricao>("nenhuma");
  const [e1NewChacote, setE1NewChacote] = useState("");
  const [reclassSlotId, setReclassSlotId] = useState<string | null>(null);
  const [reclassGalpao, setReclassGalpao] = useState<Galpao>("12");
  const [reclassRestricao, setReclassRestricao] = useState<Restricao>("autorizacao");
  const [reclassObservacao, setReclassObservacao] = useState("");
  const [resolvingCorrection, setResolvingCorrection] = useState(false);
  const resolutionInFlightRef = useRef(false);


  // Filter to show only "Aberta" divergences first, but user asked:
  // "mudar status para corrigido, gravas no historico e analise se compensa retirar a divergencia e deixar somente as abertas"
  // Let's filter to show Open by default, with a toggle button to show all / corrected ones. This is the master solution!
  const [showOnlyOpen, setShowOnlyOpen] = useState(true);

  const displayedDivergencias = showOnlyOpen 
    ? divergencias.filter(d => d.status === "Aberta")
    : divergencias;

  const groupedDivergencias: GroupedDivergence[] = groupDivergences(displayedDivergencias);
  const identityMismatchSlots = slots.filter(slot => {
    if (!slot.id.includes("::ITEM::")) return false;
    const mismatch = getSlotIdentityMismatch(slot);
    return Boolean(mismatch && mismatch.toLowerCase().includes("restrição armazenada"));
  });

  const openCorrectionDialog = (d: Divergencia) => {
    setSelectedDivergenciaId(d.id);
    setResolveObservacao("");
    if (String(d.estoque).replace(/^E/i, "") === "1") {
      const sku = getE1DivergenceSku(d) ?? "";
      setE1SkuInput(sku);
      // A quantidade física deve ser digitada após a conferência; não pré-preencher
      // com o saldo lógico para evitar uma confirmação acidental sem contagem.
      setE1PhysicalBalanceInput("");
      setE1PhysicalCountConfirmed(false);
      setE1NewGalpao("3");
      setE1NewRestricao("nenhuma");
      setE1NewChacote("");
    }
  };

  const openReclassification = (slot: WarehouseSlot) => {
    setReclassSlotId(slot.id);
    setReclassGalpao((slot.galpao === "12" ? "12" : "3") as Galpao);
    setReclassRestricao((slot.restricao || "autorizacao") as Restricao);
    setReclassObservacao("");
  };

  const handleReclassification = async () => {
    if (!canReclassifyIdentidade || isReadOnly || resolvingCorrection || resolutionInFlightRef.current) return;
    const slot = slots.find(item => item.id === reclassSlotId);
    if (!slot) {
      alert("O registro mudou ou não está mais disponível. Atualize a tela antes de reclassificar.");
      return;
    }
    resolutionInFlightRef.current = true;
    setResolvingCorrection(true);
    try {
      const saved = await onReclassifyAuxiliaryIdentity(slot, reclassGalpao, reclassRestricao, reclassObservacao.trim());
      if (saved) setReclassSlotId(null);
    } finally {
      resolutionInFlightRef.current = false;
      setResolvingCorrection(false);
    }
  };

  const handleResolveDivergencia = async () => {
    if (!canResolveDivergencia || isReadOnly) {
      alert("Seu perfil não possui permissão para corrigir divergências.");
      return;
    }

    if (!selectedDivergenciaId || resolvingCorrection || resolutionInFlightRef.current) return;

    const div = divergencias.find(item => item.id === selectedDivergenciaId);
    if (!div || div.status !== "Aberta") {
      alert("Esta divergência não está mais aberta. Atualize a tela antes de tentar novamente.");
      return;
    }

    resolutionInFlightRef.current = true;
    setResolvingCorrection(true);
    try {
      let saved = false;
      if (String(div.estoque).replace(/^E/i, "") === "1") {
        const balance = Number(e1PhysicalBalanceInput);
        if (!/^\d+$/.test(e1PhysicalBalanceInput.trim()) || !Number.isSafeInteger(balance) || balance < 0) {
          alert("Informe o saldo físico contado em peças inteiras, incluindo zero.");
          return;
        }
        if (!e1PhysicalCountConfirmed) {
          alert("Confirme que a contagem física deste SKU foi realizada.");
          return;
        }
        const sku = e1SkuInput.trim().toUpperCase();
        const hasExistingSku = slots.some(slot => slot.estoque === "1" && slot.modulo === div.modulo && slot.referencia.toUpperCase() === sku);
        const metadataForNewSlot = balance > 0 && !hasExistingSku
          ? { galpao: e1NewGalpao, restricao: e1NewRestricao, dataChacote: e1NewChacote.trim() } as E1SkuCorrectionMetadata
          : undefined;
        saved = await onResolveE1SkuDivergencia(div, sku, balance, e1PhysicalCountConfirmed, metadataForNewSlot, resolveObservacao.trim());
      } else {
        saved = await onResolveDivergencia(div, "zerar", resolveObservacao.trim());
      }
      if (saved) setSelectedDivergenciaId(null);
    } finally {
      resolutionInFlightRef.current = false;
      setResolvingCorrection(false);
    }
  };

  const handleExportCSV = async () => {
    if (!canExportReports) return;
    if (requestReportExportPermission && !(await requestReportExportPermission())) return;
    let csvContent = "\uFEFF"; // BOM for excel utf8
    csvContent += "ID;Data;Estoque;Modulo/Rua;Posicao;Ref Atual;Ref Nova;Movimentacao;Responsavel;Status\n";

    divergencias.forEach(d => {
      csvContent += `${d.id};${d.dataDivergencia};${d.estoque};${d.modulo};${d.posicao || ""};${d.refAtual || ""};${d.refNova || ""};${d.movimentacao};${d.responsavel};${d.status}\n`;
    });

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `Divergencias_PortoBrasil_${launchDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrintPDF = async () => {
    if (!canExportReports) return;
    if (requestReportExportPermission && !(await requestReportExportPermission())) return;
    const doc = new jsPDF({ orientation: "landscape" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const generatedAt = new Date().toLocaleString("pt-BR");
    const openCount = divergencias.filter(item => item.status === "Aberta").length;
    const resolvedCount = divergencias.filter(item => item.status === "Corrigida").length;
    const scopeLabel = showOnlyOpen ? "Somente divergências abertas" : "Abertas e corrigidas";

    const drawHeader = () => {
      doc.setFillColor(15, 23, 42);
      doc.rect(0, 0, pageWidth, 30, "F");
      doc.setFillColor(220, 38, 38);
      doc.rect(0, 30, pageWidth, 2, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.text("PORTO BRASIL CERÂMICA  |  GESTÃO DE ARMAZENAGEM", 14, 9);
      doc.setFontSize(17);
      doc.text("Relatório de Divergências de Estoque", 14, 19);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.text(scopeLabel.toUpperCase(), 14, 25);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.text("CONTROLE OPERACIONAL", pageWidth - 14, 10, { align: "right" });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.text(`Emitido em ${generatedAt}`, pageWidth - 14, 17, { align: "right" });

      const cardY = 35;
      const cardW = (pageWidth - 36) / 3;
      const cards = [
        { x: 14, label: "ENDEREÇOS NO RELATÓRIO", value: groupedDivergencias.length.toLocaleString("pt-BR"), color: [37, 99, 235] as [number, number, number] },
        { x: 18 + cardW, label: "DIVERGÊNCIAS ABERTAS", value: openCount.toLocaleString("pt-BR"), color: [220, 38, 38] as [number, number, number] },
        { x: 22 + cardW * 2, label: "TRATATIVAS CORRIGIDAS", value: resolvedCount.toLocaleString("pt-BR"), color: [5, 150, 105] as [number, number, number] },
      ];
      cards.forEach(card => {
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(card.x, cardY, cardW, 13, 1.5, 1.5, "FD");
        doc.setTextColor(...card.color);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7);
        doc.text(card.label, card.x + 4, cardY + 4.5);
        doc.setFontSize(10);
        doc.text(card.value, card.x + 4, cardY + 10.5);
      });
      doc.setTextColor(100, 116, 139);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.text("Registros agrupados por endereço físico para facilitar a tratativa.", 14, 53);
      doc.setDrawColor(226, 232, 240);
      doc.line(14, 56, pageWidth - 14, 56);
    };

    autoTable(doc, {
      startY: 60,
      margin: { top: 60, bottom: 14, left: 14, right: 14 },
      didDrawPage: () => {
        drawHeader();
        doc.setDrawColor(203, 213, 225);
        doc.line(14, pageHeight - 10, pageWidth - 14, pageHeight - 10);
        doc.setTextColor(100, 116, 139);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.text("Documento gerado pelo sistema de endereçamento", 14, pageHeight - 5);
        doc.text(`Página ${doc.getNumberOfPages()}`, pageWidth - 14, pageHeight - 5, { align: "right" });
      },
      didParseCell: (data) => {
        if (data.section !== "body") return;
        const row = groupedDivergencias[data.row.index];
        if (row?.status === "Aberta") data.cell.styles.fillColor = [254, 242, 242];
        if (row?.status === "Corrigida") data.cell.styles.fillColor = [236, 253, 245];
      },
      head: [[
        "Protocolo", "Data", "Motivo", "Estoque", "Módulo", "Posição",
        "Qtd", "SKU Confl.", "SKU Corr.", "Saldo", "Agente", "Status"
      ]],
      body: groupedDivergencias.map((d: any) => [
        d.id, d.dataDivergencia, d.tipoDivergencia, d.estoque, d.modulo,
        String(d.estoque).replace(/^E/i, "") === "1" ? (d.groupSku || "SKU não identificado") : (d.posicao || "-"), d.qtdDivergencias, d.refAtual || "-", d.refNova || "-",
        Number(d.movimentacao || 0).toLocaleString("pt-BR"), d.responsavel, d.status
      ]),
      styles: { font: "helvetica", fontSize: 7, cellPadding: 2, overflow: "linebreak", textColor: [51, 65, 85] },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 34 },
        2: { cellWidth: 38 },
        7: { cellWidth: 20 },
        8: { cellWidth: 20 },
        10: { cellWidth: 28 },
      },
    });

    doc.save(`Divergencias_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const handlePrint = async () => {
  if (!canExportReports) return;
  if (requestReportExportPermission && !(await requestReportExportPermission())) return;

  const printContent = document.getElementById("divergencias-print");

  if (!printContent) return;

  const printWindow = window.open("", "_blank");

  if (!printWindow) return;

  printWindow.document.write(`
    <html>
      <head>
        <title>Relatório de Divergências</title>
       <style>

          body{
            font-family: Arial, sans-serif;
            padding:20px;
          }
          
          h1{
            margin-bottom:20px;
          }
          
          table{
            width:100%;
            border-collapse:collapse;
            font-size:11px;
          }
          
          thead tr{
            background:#f1f5f9;
          }
          
          th{
            padding:10px;
            border:1px solid #cbd5e1;
            text-transform:uppercase;
            font-size:9px;
            font-weight:700;
          }
          
          td{
            padding:8px;
            border:1px solid #e2e8f0;
          }
          
          tr:nth-child(even){
            background:#fafafa;
          }
          
          .no-print{
            display:none !important;
          }
          
          </style>
      </head>
      <body>
          <h1>
          RELATÓRIO DE DIVERGÊNCIAS DE ESTOQUE
        </h1>
        
        <p>
          Gerado em ${new Date().toLocaleString("pt-BR")}
        </p>
        
        <hr style="margin:15px 0;">
      
        ${printContent.innerHTML}
      </body>
    </html>
  `);

  printWindow.document.close();

  setTimeout(() => {
    printWindow.print();
  }, 500);
};
  const divergenciasCorrigidas = divergencias.filter(
  d => d.status === "Corrigida" &&
       d.dataCorrecao &&
       d.dataDivergencia
);

const tempoMedio =
  divergenciasCorrigidas.length > 0
    ? (
        divergenciasCorrigidas.reduce((acc, d) => {
          const inicio = new Date(d.dataDivergencia || "").getTime();
          const fim = new Date(d.dataCorrecao || "").getTime();

          return acc + ((fim - inicio) / (1000 * 60 * 60 * 24));
        }, 0) / divergenciasCorrigidas.length
      ).toFixed(1)
    : "0";
  
  return (
    <div className="space-y-6 animate-fade-in">
      
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
        
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-slate-100 mb-6 no-print">
          <div>
            <h3 className="text-md font-bold text-slate-800 flex items-center gap-2 uppercase tracking-wide">
              <AlertOctagon className="w-5 h-5 text-red-500 animate-pulse" />
              Relatório de Divergências de Estoque
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Divergências geradas automaticamente no fluxo de lançamentos por conflito físico ou saldo indisponível.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setShowOnlyOpen(!showOnlyOpen)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition duration-150 cursor-pointer ${
                showOnlyOpen 
                  ? "bg-red-50 hover:bg-red-100 text-red-700 border-red-200" 
                  : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300"
              }`}
            >
              {showOnlyOpen ? "Exibindo: Somente Abertas" : "Exibindo: Todas Divergências"}
            </button>
            {canExportReports && (
              <>
                <button
                  onClick={handleExportCSV}
                  className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg px-3.5 py-2 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer uppercase tracking-wider"
                >
                  <FileSpreadsheet className="w-4 h-4" /> Exportar Excel
                </button>
                <button
                  onClick={handlePrintPDF}
                  className="bg-slate-55 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg px-3.5 py-2 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer uppercase tracking-wider"
                >
                  <Printer className="w-4 h-4" /> Exportar PDF
                </button>
              </>
            )}
          </div>
        </div>

        {identityMismatchSlots.length > 0 && (
          <section className="mb-5 rounded-xl border border-amber-200 bg-amber-50/70 p-4 no-print">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-black uppercase tracking-wide text-amber-900">Identidades de endereço inconsistentes</h4>
                <p className="mt-1 text-[11px] text-amber-800">Itens com SKU/restrição incompatíveis com o sufixo do ID. Eles são exibidos mesmo sem divergência aberta.</p>
              </div>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-[10px] font-black text-amber-900">{identityMismatchSlots.length} registro(s)</span>
            </div>
            <div className="mt-3 space-y-2">
              {identityMismatchSlots.map(slot => {
                const identity = getAuxiliarySlotIdentity(slot.id);
                return (
                  <div key={slot.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-white p-3">
                    <div className="min-w-[220px] flex-1 text-[11px]">
                      <div className="font-black text-slate-800">E{slot.estoque} / M{slot.modulo} / {slot.posicao} • SKU {slot.referencia}</div>
                      <div className="mt-1 text-amber-800">ID: {identity?.restricao ?? "inválida"} • Restrição salva: {slot.restricao}</div>
                      <div className="mt-1 text-slate-500">Saldo preservado: {Number(slot.saldo).toLocaleString("pt-BR")} peças • Galpão {slot.galpao}</div>
                    </div>
                    {canReclassifyIdentidade && (
                      <button type="button" disabled={isReadOnly} onClick={() => !isReadOnly && openReclassification(slot)} className="rounded-lg bg-amber-700 px-3 py-2 text-[10px] font-black uppercase text-white disabled:opacity-40">
                        Reclassificar identidade
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* STATS AREA */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
          <div className="bg-red-50 border border-red-200 p-4 rounded-xl text-center">
            <span className="text-[10px] uppercase font-black tracking-wider text-red-500 block">Divergências Abertas</span>
            <span className="text-2xl font-black text-red-700 mt-1 block">
              {divergencias.filter(d => d.status === "Aberta").length}
            </span>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-xl text-center">
            <span className="text-[10px] uppercase font-black tracking-wider text-emerald-500 block">Tratativas Resolvidas</span>
            <span className="text-2xl font-black text-emerald-700 mt-1 block">
              {divergencias.filter(d => d.status === "Corrigida").length}
            </span>
          </div>
          <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl text-center">
            <span className="text-[10px] uppercase font-black tracking-wider text-slate-450 block">
              Tempo Médio
            </span>
          
            <span className="text-2xl font-black text-slate-700 mt-1 block">
              {tempoMedio} dias
            </span>
          
            <span className="text-[11px] text-slate-400 block mt-1">
              Resolução de divergências
            </span>
          </div>
        </div>

        {/* GRID OF DISCREPANCIES */}
        <div
            id="divergencias-print"
            className="overflow-x-auto text-[11px] font-sans"
          >
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-600 border-b border-slate-200 uppercase font-black text-[9px] tracking-wider">
                <th className="py-3 px-3">Protocolo</th>
                <th className="py-3 px-3">Data Log</th>
                <th className="py-3 px-3">Motivo Crítico</th>
                <th className="py-3 px-3 font-mono">Estoque</th>
                <th className="py-3 px-3">Módulo / Rua</th>
                <th className="py-3 px-3">Posição / SKU E1</th>
                <th className="py-3 px-3 text-center">Qtd. Div.</th>
                <th className="py-3 px-3 font-mono text-center">SKU Conflitante</th>
                <th className="py-3 px-3 font-mono text-center">SKU Corrigido</th>
                <th className="py-3 px-3 text-right">Saldo Retido</th>
                <th className="py-3 px-3">Agente</th>
                <th className="py-3 px-3 text-center">Etapa</th>
                {canResolveDivergencia && <th className="py-3 px-2 text-center no-print">Ação Lógica</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-150 relative text-[11.5px] font-medium text-slate-700">
              {groupedDivergencias.length > 0 ? (
                groupedDivergencias.map((d: any) => (
                  <tr key={d.id} className={`hover:bg-slate-50 transition border-b border-slate-150 ${
                    d.status === "Aberta" ? "bg-red-50/15" : "bg-emerald-50/5 opacity-80"
                  }`}>
                    <td className="py-3 px-3 font-extrabold text-blue-600">{d.id}</td>
                    <td className="py-3 px-3 font-mono text-slate-450">{d.dataDivergencia}</td>
                    <td className="py-3 px-3 font-bold text-red-700 max-w-[160px] leading-snug">{d.tipoDivergencia}</td>
                    <td className="py-3 px-3 font-black text-slate-800">{d.estoque.replace("E", "")}</td>
                    <td className="py-3 px-3 font-bold font-mono text-slate-800">{d.modulo.replace(/^[RM]/i, "")}</td>
                    <td className="py-3 px-3 text-slate-700 font-bold font-mono">{String(d.estoque).replace(/^E/i, "") === "1" ? (d.groupSku ? `SKU ${d.groupSku}` : "SKU não identificado") : (d.posicao || "—")}</td>
                    <td className="py-3 px-3 text-center">
                      <span className={`px-2 py-1 rounded-full text-[10px] font-black ${
                        d.qtdDivergencias > 1
                          ? "bg-red-100 text-red-700"
                          : "bg-slate-100 text-slate-600"
                      }`}>
                        {d.qtdDivergencias}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center font-mono">
                      {d.refAtual ? (
                        <span className="bg-slate-105 border border-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-black text-[10px]">
                          {d.refAtual}
                        </span>
                      ) : "Vazio"}
                    </td>
                    <td className="py-3 px-3 text-center font-mono">
                      <span className="bg-blue-50 border border-blue-200 text-blue-900 px-1.5 py-0.5 rounded font-black text-[10px]">
                        {d.refNova}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-black text-slate-800 pr-6">{d.movimentacao.toLocaleString()} pçs</td>
                    <td className="py-3 px-3 text-slate-600 font-bold">{d.responsavel}</td>
                    <td className="py-3 px-3 text-center">
                      <span className={`text-[9px] font-black px-2 py-0.5 rounded-full border uppercase ${
                        d.status === "Aberta" 
                          ? "bg-red-50 text-red-700 border-red-200" 
                          : "bg-emerald-55 bg-emerald-50 text-emerald-800 border-emerald-200"
                      }`}>
                        {d.status}
                      </span>
                    </td>

                    {canResolveDivergencia && (
                      <td className="py-3 px-2 text-center no-print">
                        {d.status === "Aberta" ? (
                          <button
                           disabled={isReadOnly}
                            onClick={() => !isReadOnly && openCorrectionDialog(d)}
                            className="bg-slate-900 hover:bg-red-650 hover:bg-black font-extrabold text-[10px] text-white px-2.5 py-1.5 rounded-lg border border-slate-700 transition cursor-pointer"
                          >
                            Corrigir
                          </button>
                        ) : (
                          <div className="text-[10px] text-slate-400 font-bold italic leading-tight">
                            Aprovado {d.dataCorrecao} <br />
                            por {d.corrigidoPor}
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={13} className="py-20 text-center text-slate-400 font-medium bg-slate-50">
                    Fila de divergências zerada! Não há nenhum conflito aberto no estoque do Galpão.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* DIALOG MODAL RESOLVER MANUALMENTE */}
        {selectedDivergenciaId && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 no-print">
            <div className="bg-white border border-slate-250 rounded-xl p-6 shadow-2xl max-w-lg w-full space-y-4 animate-scale-up">
              
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[10px] text-indigo-605 text-indigo-600 font-bold block uppercase tracking-wider mb-0.5">Auditoria Logística • Correção de Inventário</span>
                  <h4 className="text-md font-black text-slate-920">Ajuste Manual Físico</h4>
                </div>
                <button 
                  disabled={resolvingCorrection}
                  onClick={() => !resolvingCorrection && setSelectedDivergenciaId(null)}
                  className="text-slate-400 hover:text-slate-700 font-black text-md cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {(() => {
                const div = divergencias.find(d => d.id === selectedDivergenciaId);
                if (!div) return null;
            
            const selectedSku = String(div.estoque).replace(/^E/i, "") === "1" ? getE1DivergenceSku(div) : null;
            const qtdCorrigidas = divergencias.filter(x =>
              x.status === "Aberta" &&
              x.estoque === div.estoque &&
              x.modulo === div.modulo &&
              (String(div.estoque).replace(/^E/i, "") === "1"
                ? selectedSku !== null && getE1DivergenceSku(x) === selectedSku
                : x.posicao === div.posicao)
            ).length;
            
                return (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-2 leading-relaxed font-sans text-slate-650">
                    <div>
                      <span className="text-[9px] text-slate-400 block font-bold uppercase">Endereço de Conflito:</span>
                      <strong className="text-slate-800">Estoque {div.estoque.replace("E", "")} • Módulo/Rua: {div.modulo.replace(/^[RM]/i, "")} {div.posicao ? `• Posição: ${div.posicao}` : ""}</strong>
                    </div>

                    <div className="bg-red-50 border border-red-200 rounded-lg p-2">
                        <span className="text-red-700 font-black text-[11px]">
                          {qtdCorrigidas} divergência(s) aberta(s) {String(div.estoque).replace(/^E/i, "") === "1" ? "para este SKU" : "nesta posição"}
                        </span>
                      
                        <div className="text-[10px] text-red-600 mt-1">
                          Ao confirmar, somente as divergências identificadas para este escopo serão encerradas: SKU/módulo no E1 ou endereço físico no E2/E3.
                        </div>
                      </div>
                    
                    <div>
                      <span className="text-[9px] text-slate-400 block font-bold uppercase">Motivo registrado pelo robô:</span>
                      <strong className="text-red-700 font-bold">{div.tipoDivergencia}</strong>
                    </div>
                    <div className="pt-2 border-t border-slate-200/50 text-[10px] italic text-slate-500">
                      OBS: {div.observacao}
                    </div>
                  </div>
                );
              })()}

              <div className="space-y-3 font-sans">
                
                {(() => {
                  const selected = divergencias.find(item => item.id === selectedDivergenciaId);
                  if (selected && String(selected.estoque).replace(/^E/i, "") === "1") {
                    const skuIdentificado = getE1DivergenceSku(selected);
                    const current = skuIdentificado ? slots.find(slot => slot.estoque === "1" && normalizeModuleKey(slot.modulo) === normalizeModuleKey(selected.modulo) && slot.referencia.toUpperCase() === skuIdentificado) : undefined;
                    const isNewPositive = Number(e1PhysicalBalanceInput) > 0 && !current;
                    return (
                      <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50 p-3">
                        <strong className="block text-[11px] font-black uppercase text-blue-900">Correção física E1 por SKU</strong>
                        <p className="text-[10px] leading-relaxed text-blue-800">Informe a quantidade física contada deste SKU no módulo. Os demais itens da rua não serão alterados.</p>
                        {skuIdentificado ? (
                          <div>
                            <label className="mb-1 block text-[9px] font-black uppercase text-slate-500">SKU identificado</label>
                            <input value={skuIdentificado} readOnly disabled className="w-full rounded border border-slate-300 bg-slate-100 p-2 text-xs font-bold" />
                          </div>
                        ) : (
                          <p className="rounded border border-amber-300 bg-amber-50 p-2 text-[10px] font-bold text-amber-900">Não foi possível identificar um único SKU a partir do registro. A correção fica bloqueada para evitar ajustar o item errado. Solicite análise manual.</p>
                        )}
                        <div>
                          <label className="mb-1 block text-[9px] font-black uppercase text-slate-500">Saldo físico contado (peças)</label>
                          <input type="number" min="0" step="1" value={e1PhysicalBalanceInput} onChange={event => { setE1PhysicalBalanceInput(event.target.value); setE1PhysicalCountConfirmed(false); }} disabled={resolvingCorrection} className="w-full rounded border border-slate-300 bg-white p-2 text-xs font-bold" />
                        </div>
                        <label className="flex items-start gap-2 rounded border border-blue-200 bg-white p-2 text-[10px] font-bold text-blue-900">
                          <input type="checkbox" checked={e1PhysicalCountConfirmed} onChange={event => setE1PhysicalCountConfirmed(event.target.checked)} disabled={resolvingCorrection || !/^\d+$/.test(e1PhysicalBalanceInput.trim())} className="mt-0.5" />
                          Confirmo que realizei a contagem física deste SKU neste módulo.
                        </label>
                        {current && <p className="text-[10px] text-blue-800">Saldo atual no sistema: <strong>{current.saldo.toLocaleString("pt-BR")} peças</strong>{/^\d+$/.test(e1PhysicalBalanceInput.trim()) ? <>. Diferença prevista: <strong>{(Number(e1PhysicalBalanceInput) - current.saldo).toLocaleString("pt-BR")} peças</strong>.</> : ". Informe a contagem física para calcular a diferença."}</p>}
                        {isNewPositive && (
                          <div className="grid grid-cols-2 gap-2 rounded-lg border border-blue-100 bg-white p-2">
                            <label className="text-[9px] font-bold text-slate-600">Galpão
                              <select value={e1NewGalpao} onChange={event => { const value=event.target.value as Galpao; setE1NewGalpao(value); if (value === "12") setE1NewRestricao("autorizacao"); }} className="mt-1 w-full rounded border border-slate-300 p-2 text-xs"><option value="3">3</option><option value="12">12</option></select>
                            </label>
                            <label className="text-[9px] font-bold text-slate-600">Restrição
                              <select value={e1NewRestricao} onChange={event => setE1NewRestricao(event.target.value as Restricao)} className="mt-1 w-full rounded border border-slate-300 p-2 text-xs"><option value="nenhuma">Nenhuma</option><option value="teste">Teste</option><option value="autorizacao">Autorização</option><option value="outra">Outra</option></select>
                            </label>
                            <label className="col-span-2 text-[9px] font-bold text-slate-600">Data Chacote
                              <input value={e1NewChacote} onChange={event => setE1NewChacote(event.target.value)} placeholder="DD/MM/AAAA ou NT" className="mt-1 w-full rounded border border-slate-300 p-2 text-xs" />
                            </label>
                          </div>
                        )}
                      </div>
                    );
                  }
                  return (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                      <strong className="block text-[11px] font-black uppercase text-amber-900">Zerar endereço (vaga limpa)</strong>
                      <p className="mt-1 text-[10px] font-medium leading-relaxed text-amber-800">
                        Confirme somente depois de verificar fisicamente que a posição está vazia. A operação registra as saídas dos saldos cadastrados,
                        mantém a linha-base com saldo zero, remove auxiliares da posição e encerra as divergências ainda abertas desse endereço.
                        Depois, faça a entrada correta do item pelo fluxo normal.
                      </p>
                    </div>
                  );
                })()}

                <div>
                  <label className="text-[10px] font-black text-slate-500 uppercase block mb-1">OBSERVAÇÃO (OPCIONAL)</label>
                  <textarea
                    value={resolveObservacao}
                    onChange={(e) => setResolveObservacao(e.target.value)}
                    rows={2}
                    placeholder="Motivo ou detalhe do zeramento físico"
                    className="w-full resize-none bg-slate-50 border border-slate-300 rounded p-2 text-xs font-semibold text-slate-800"
                  />
                </div>

              </div>

              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  disabled={isReadOnly || resolvingCorrection || (() => {
                    const selected = divergencias.find(item => item.id === selectedDivergenciaId);
                    return Boolean(selected && String(selected.estoque).replace(/^E/i, "") === "1" &&
                      (getE1DivergenceSku(selected) === null || !/^\d+$/.test(e1PhysicalBalanceInput.trim()) || !e1PhysicalCountConfirmed));
                  })()}
                  onClick={() => !isReadOnly && !resolvingCorrection && handleResolveDivergencia()}
                  className="flex-1 bg-red-600 hover:bg-red-700 text-white rounded-lg py-2.5 text-xs font-bold transition shadow cursor-pointer uppercase text-center"
                >
                  {resolvingCorrection ? "Salvando..." : (String(divergencias.find(item => item.id === selectedDivergenciaId)?.estoque ?? "").replace(/^E/i, "") === "1" ? "Confirmar correção E1" : "Zerar endereço")}
                </button>
                <button
                  type="button"
                  disabled={resolvingCorrection}
                  onClick={() => !resolvingCorrection && setSelectedDivergenciaId(null)}
                  className="flex-1 bg-slate-200 text-slate-700 rounded-lg py-2.5 text-xs font-bold hover:bg-slate-300 transition cursor-pointer text-center"
                >
                  Cancelar
                </button>
              </div>

            </div>
          </div>
        )}

        {reclassSlotId && (() => {
          const slot = slots.find(item => item.id === reclassSlotId);
          const identity = slot ? getAuxiliarySlotIdentity(slot.id) : null;
          if (!slot || !identity) return null;
          return (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4 no-print">
              <div className="w-full max-w-lg space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
                <div className="flex items-start justify-between gap-3">
                  <div><span className="text-[10px] font-bold uppercase tracking-wide text-amber-700">Auditoria de identidade</span><h4 className="text-base font-black text-slate-900">Reclassificar item auxiliar</h4></div>
                  <button type="button" disabled={resolvingCorrection} onClick={() => setReclassSlotId(null)} className="text-slate-400">✕</button>
                </div>
                <div className="rounded-lg bg-slate-50 p-3 text-[11px] space-y-1">
                  <div><strong>Endereço:</strong> E{slot.estoque} / M{slot.modulo} / {slot.posicao}</div>
                  <div><strong>SKU:</strong> {slot.referencia} • <strong>Saldo:</strong> {slot.saldo.toLocaleString("pt-BR")} peças</div>
                  <div className="break-all"><strong>ID antigo:</strong> {slot.id}</div>
                  <div><strong>Restrição no ID:</strong> {identity.restricao} • <strong>Restrição gravada:</strong> {slot.restricao}</div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-[10px] font-bold text-slate-600">Galpão
                    <select value={reclassGalpao} onChange={event => { const value=event.target.value as Galpao; setReclassGalpao(value); if(value==="12") setReclassRestricao("autorizacao"); }} className="mt-1 w-full rounded border border-slate-300 p-2 text-xs"><option value="3">3</option><option value="12">12</option></select>
                  </label>
                  <label className="text-[10px] font-bold text-slate-600">Restrição correta
                    <select value={reclassRestricao} onChange={event => setReclassRestricao(event.target.value as Restricao)} className="mt-1 w-full rounded border border-slate-300 p-2 text-xs"><option value="nenhuma">Nenhuma</option><option value="teste">Teste</option><option value="autorizacao">Autorização</option><option value="outra">Outra</option></select>
                  </label>
                </div>
                <label className="block text-[10px] font-bold text-slate-600">Observação da reclassificação
                  <textarea rows={2} value={reclassObservacao} onChange={event => setReclassObservacao(event.target.value)} className="mt-1 w-full rounded border border-slate-300 p-2 text-xs" placeholder="Ex.: classificação confirmada no Galpão 12" />
                </label>
                <p className="text-[10px] leading-relaxed text-amber-800">A quantidade e o histórico anterior serão preservados. O sistema registrará o ID anterior e o novo ID em uma operação atômica.</p>
                <div className="flex gap-2">
                  <button type="button" disabled={resolvingCorrection} onClick={() => setReclassSlotId(null)} className="flex-1 rounded-lg bg-slate-100 py-2 text-xs font-bold text-slate-700">Cancelar</button>
                  <button type="button" disabled={resolvingCorrection} onClick={() => void handleReclassification()} className="flex-1 rounded-lg bg-amber-700 py-2 text-xs font-bold text-white">{resolvingCorrection ? "Salvando..." : "Confirmar reclassificação"}</button>
                </div>
              </div>
            </div>
          );
        })()}

      </div>

    </div>
  );
};
