import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import type { ApiAssistantReply } from "@/contracts/api";
import { assistantActionPath } from "../model/assistantLinks";

/** A column holds numbers when every cell in it is a count, so it is right-aligned. */
function numericColumns(rows: string[][], columns: number) {
  return Array.from({ length: columns }, (_, index) => rows.length > 0 && rows.every((row) => /^[\d,.%+−-]+$/.test(row[index] ?? "")));
}

/**
 * One answer: the sentence, its supporting facts, an optional table, caveats, what it is based on
 * and the pages it points to. Suggested questions are drawn by the panel.
 */
export function AssistantReplyView({ reply, onNavigate }: { reply: ApiAssistantReply; onNavigate: () => void }) {
  const table = reply.table ?? null;
  const numeric = table ? numericColumns(table.rows, table.columns.length) : [];
  return (
    <div className="tanaw-insights__answer" lang={reply.language === "tl" ? "fil" : "en"}>
      <p className="tanaw-insights__text">{reply.text}</p>
      {reply.details && reply.details.length > 0 && (
        <ul className="tanaw-insights__details">
          {reply.details.map((detail) => (
            <li key={detail}>{detail}</li>
          ))}
        </ul>
      )}
      {table && table.rows.length > 0 && (
        <div className="tanaw-insights__table-wrap">
          <table className="tanaw-insights__table">
            <thead>
              <tr>
                {table.columns.map((column, index) => (
                  <th key={column} scope="col" className={numeric[index] ? "is-numeric" : undefined}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, rowIndex) => (
                <tr key={`${rowIndex}-${row[0]}`}>
                  {row.map((cell, index) => (
                    <td key={`${table.columns[index]}-${index}`} className={numeric[index] ? "is-numeric" : undefined}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {reply.notes && reply.notes.length > 0 && (
        <ul className="tanaw-insights__notes" aria-label="Notes">
          {reply.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      {reply.basis && <p className="tanaw-insights__basis">{reply.basis}</p>}
      {reply.actions && reply.actions.length > 0 && (
        <div className="tanaw-insights__actions">
          {reply.actions.map((action) => (
            <Link key={`${action.target}-${action.enterpriseId ?? ""}-${action.month ?? ""}`} to={assistantActionPath(action)} onClick={onNavigate} className="tanaw-insights__action">
              {action.label}
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
