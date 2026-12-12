import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SettingsSaveBar } from "@/shared/ui-kit/patterns/GeneralSettings";
import { UnsavedChangesBar } from "@/shared/ui-kit/patterns/UnsavedChangesBar";

const noop = () => undefined;

describe("UnsavedChangesBar", () => {
  it("keeps an empty live region and no buttons while there is nothing to save", () => {
    const markup = renderToStaticMarkup(<UnsavedChangesBar status="saved" message="" savingMessage="Saving settings..." saveLabel="Save settings" onDiscard={noop} />);
    expect(markup).toContain('<p role="status" class="tanaw-unsaved-bar__status"></p>');
    expect(markup).not.toContain("Discard");
    expect(markup).not.toContain("Save settings");
  });

  it("offers Discard and a save that submits the named form while there are changes", () => {
    const markup = renderToStaticMarkup(
      <UnsavedChangesBar status="dirty" message="Unsaved changes in Security" savingMessage="Saving settings..." saveLabel="Save settings" formId="settings-form" onDiscard={noop} />,
    );
    expect(markup).toContain("Unsaved changes in Security");
    expect(markup).toContain('class="tanaw-unsaved-bar__dot"');
    expect(markup).toMatch(/<button type="button" data-variant="ghost"[^>]*><span[^>]*>Discard<\/span><\/button>/);
    // The narrowest phones show the label's first word; the whole label stays the button's name.
    expect(markup).toMatch(/<button type="submit" data-variant="primary"[^>]*form="settings-form"><span[^>]*><span class="tanaw-unsaved-bar__save">Save settings<\/span><span aria-hidden="true" class="tanaw-unsaved-bar__save-short">Save<\/span><\/span><\/button>/);
  });

  it("blocks both actions while saving", () => {
    const markup = renderToStaticMarkup(<UnsavedChangesBar status="saving" message="" savingMessage="Saving settings..." saveLabel="Save settings" onSave={noop} onDiscard={noop} />);
    expect(markup).toContain("Saving settings...");
    expect(markup).toContain('aria-busy="true"');
    expect(markup.match(/disabled=""/g)).toHaveLength(2);
  });
});

describe("SettingsSaveBar", () => {
  it("is the floating bar: no Discard or save action until the form changes", () => {
    const markup = renderToStaticMarkup(
      <SettingsSaveBar busy={false} dirty={false} onDiscard={noop}>
        Save changes
      </SettingsSaveBar>,
    );
    expect(markup).toContain("tanaw-unsaved-bar tanaw-settings-save-bar");
    expect(markup).toContain('role="status"');
    expect(markup).not.toContain("Discard");
    expect(markup).not.toContain("Save changes");
  });

  it("says Unsaved changes and offers Discard and the save action once the form changes", () => {
    const markup = renderToStaticMarkup(
      <SettingsSaveBar busy={false} dirty onDiscard={noop}>
        Update password
      </SettingsSaveBar>,
    );
    expect(markup).toContain("Unsaved changes");
    expect(markup).toContain(">Discard</span></button>");
    expect(markup).toContain('<span class="tanaw-unsaved-bar__save">Update password</span><span aria-hidden="true" class="tanaw-unsaved-bar__save-short">Update</span></span></button>');
  });

  it("keeps saving in view without Discard when nothing is left to discard", () => {
    const markup = renderToStaticMarkup(
      <SettingsSaveBar busy dirty={false} onDiscard={noop} busyLabel="Updating password...">
        Update password
      </SettingsSaveBar>,
    );
    expect(markup).toContain("Updating password...");
    expect(markup).not.toContain("Discard");
    expect(markup).toContain('<span class="tanaw-unsaved-bar__save">Update password</span>');
  });
});
