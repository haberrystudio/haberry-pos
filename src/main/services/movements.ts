/**
 * Every line of goods that moved, sales positive and returns negative, each
 * dated by the day it actually happened.
 *
 * A return used to be written back onto the original bill. That moved money
 * backwards in time: goods sold on the 23rd and brought back on the 25th made
 * the 23rd's takings shrink two days later, so a day that had been counted and
 * closed no longer matched its own report. Here a return is its own dated row.
 * The 23rd keeps what the 23rd sold, and the 25th carries what came back.
 *
 * It is also the one place that knows a handset from everything else, which is
 * what lets the reports keep the two apart.
 */
export const MOVEMENTS = `
  SELECT i.at               AS at,
         it.name_snapshot   AS name,
         it.qty             AS qty,
         it.line_total      AS sales,
         it.line_profit     AS profit,
         it.product_id      AS product_id,
         it.handset_unit_id AS handset_unit_id,
         0                  AS is_return
    FROM invoice_items it
    JOIN invoices i ON i.id = it.invoice_id
   WHERE i.status = 'final'
  UNION ALL
  SELECT r.at,
         ri.name_snapshot,
         -ri.qty,
         -ri.line_total,
         -(ri.line_total - ri.cost_snapshot * ri.qty),
         ri.product_id,
         (SELECT handset_unit_id FROM invoice_items WHERE id = ri.invoice_item_id),
         1
    FROM return_items ri
    JOIN returns r ON r.id = ri.return_id
`

/** Handsets are tracked units; everything else is shelf stock. */
export const IS_MOBILE = 'handset_unit_id IS NOT NULL'
