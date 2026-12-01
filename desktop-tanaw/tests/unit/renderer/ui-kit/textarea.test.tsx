import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Textarea } from "../../../../src/ui-kit/components/Textarea";

describe("Textarea", () => {
  it("puts the field look on a shell and keeps the text area inside it, with no drag handle class", () => {
    const markup = renderToStaticMarkup(<Textarea id="note" rows={3} maxLength={240} placeholder="Write a note" className="mt-2" defaultValue="" />);
    expect(markup).toMatch(/^<span class="tanaw-textarea mt-2">/);
    expect(markup).toContain('class="tanaw-textarea__input"');
    expect(markup).toContain('rows="3"');
    expect(markup).toContain('maxLength="240"');
    expect(markup).toContain('id="note"');
    expect(markup).not.toContain("resize-y");
  });

  it("marks the shell and the text area invalid, from the invalid prop or aria-invalid", () => {
    for (const markup of [renderToStaticMarkup(<Textarea invalid defaultValue="" />), renderToStaticMarkup(<Textarea aria-invalid="true" defaultValue="" />)]) {
      expect(markup).toContain('data-invalid="true"');
      expect(markup).toContain('aria-invalid="true"');
    }
    expect(renderToStaticMarkup(<Textarea defaultValue="" />)).not.toContain("invalid");
  });

  it("marks the shell disabled so it can show the disabled field", () => {
    expect(renderToStaticMarkup(<Textarea disabled defaultValue="" />)).toContain('data-disabled="true"');
  });

  it("starts at four lines when no rows are given", () => {
    expect(renderToStaticMarkup(<Textarea defaultValue="" />)).toContain('rows="4"');
  });
});
