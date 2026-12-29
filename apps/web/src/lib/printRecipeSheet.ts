/**
 * Gera e imprime a Ficha Técnica (A4) de um produto/receita de produção própria.
 */
export function printTechnicalSheet(recipe: any) {
  const fmt = (v: number) =>
    Number(v || 0).toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const items: any[] = Array.isArray(recipe?.items) ? recipe.items : [];
  const ingredients = items.filter((it) => it.itemRole !== "PACKAGING");
  const packaging = items.filter((it) => it.itemRole === "PACKAGING");

  const calcCost = (list: any[]) =>
    list.reduce(
      (acc, it) => acc + Number(it.quantity || 0) * Number(it.product?.cost || 0),
      0
    );

  const ingCost = calcCost(ingredients);
  const pkgCost = calcCost(packaging);
  const totalCost = ingCost + pkgCost;
  const yieldQty = Math.max(Number(recipe?.yield || 1), 0.0001);
  const unitCost = totalCost / yieldQty;
  const salePrice = Number(recipe?.product?.price || 0);

  const renderRows = (list: any[]) => {
    if (list.length === 0) {
      return `<tr><td colspan="5" style="text-align:center;color:#64748b;padding:8px;">Nenhum item cadastrado</td></tr>`;
    }
    return list
      .map((it) => {
        const qty = Number(it.quantity || 0);
        const unit = it.unit || it.product?.unit || "UN";
        const cost = Number(it.product?.cost || 0);
        const sub = qty * cost;
        return `
          <tr>
            <td>${it.product?.name || "Insumo"}</td>
            <td style="text-align:right;font-family:monospace;">${qty}</td>
            <td style="text-align:center;">${unit}</td>
            <td style="text-align:right;font-family:monospace;">R$ ${fmt(cost)}</td>
            <td style="text-align:right;font-family:monospace;font-weight:700;">R$ ${fmt(sub)}</td>
          </tr>`;
      })
      .join("");
  };

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>Ficha Técnica - ${recipe?.product?.name || "Produto"}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; font-size: 12px; }
  .header { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; }
  .title { font-size: 18px; font-weight: 900; margin: 0; }
  .sub { font-size: 11px; color: #475569; margin-top: 3px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 16px; }
  .card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
  .card-label { font-size: 9.5px; text-transform: uppercase; color: #64748b; font-weight: 700; }
  .card-val { font-size: 14px; font-weight: 900; margin-top: 2px; font-family: monospace; }
  h3 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; background: #e2e8f0; padding: 6px 10px; border-radius: 4px; margin: 14px 0 6px 0; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; font-size: 11px; }
  th { background: #f1f5f9; text-align: left; font-size: 10px; text-transform: uppercase; }
  .notes { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; background: #fff; min-height: 45px; white-space: pre-wrap; font-size: 11px; }
  .footer { margin-top: 18px; font-size: 10px; color: #64748b; text-align: right; }
</style>
</head><body>
  <div class="header">
    <div>
      <h1 class="title">FICHA TÉCNICA DE PRODUÇÃO</h1>
      <div class="sub"><strong>Produto:</strong> ${recipe?.product?.name || "—"}</div>
    </div>
    <div style="text-align:right;font-size:11px;">
      <div><strong>Rendimento:</strong> ${yieldQty} ${recipe?.product?.unit || "UN"}</div>
      <div>Emissão: ${new Date().toLocaleString("pt-BR")}</div>
    </div>
  </div>

  <div class="grid">
    <div class="card"><div class="card-label">Custo Insumos</div><div class="card-val">R$ ${fmt(ingCost)}</div></div>
    <div class="card"><div class="card-label">Custo Embalagens</div><div class="card-val">R$ ${fmt(pkgCost)}</div></div>
    <div class="card"><div class="card-label">Custo Unitário</div><div class="card-val">R$ ${fmt(unitCost)}</div></div>
    <div class="card"><div class="card-label">Preço de Venda</div><div class="card-val">R$ ${fmt(salePrice)}</div></div>
  </div>

  <h3>Insumos / Matéria-Prima (${ingredients.length})</h3>
  <table>
    <thead><tr><th>Descrição</th><th style="text-align:right;width:70px;">Qtd</th><th style="text-align:center;width:55px;">Un</th><th style="text-align:right;width:90px;">Custo Un.</th><th style="text-align:right;width:95px;">Subtotal</th></tr></thead>
    <tbody>${renderRows(ingredients)}</tbody>
  </table>

  <h3>Embalagens (${packaging.length})</h3>
  <table>
    <thead><tr><th>Descrição</th><th style="text-align:right;width:70px;">Qtd</th><th style="text-align:center;width:55px;">Un</th><th style="text-align:right;width:90px;">Custo Un.</th><th style="text-align:right;width:95px;">Subtotal</th></tr></thead>
    <tbody>${renderRows(packaging)}</tbody>
  </table>

  ${recipe?.instructions ? `<h3>Modo de Preparo / Instruções</h3><div class="notes">${recipe.instructions}</div>` : ""}

  <div class="footer">Custo Total da Receita: <strong>R$ ${fmt(totalCost)}</strong> · Cybertech RP</div>
</body></html>`;

  const win = window.open("", "_blank", "width=850,height=900");
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    setTimeout(() => {
      win.focus();
      win.print();
    }, 300);
  }
}
