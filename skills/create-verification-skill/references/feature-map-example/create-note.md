# Create a note

Create a titled note and reopen it later, or discard a draft without creating a record.

## Sub-features

- `create-open`: Open a blank editor.
- `create-save`: Save title and body and read both back.
- `create-cancel`: Cancel a distinct unsaved draft and verify that it wasn't saved.

## How to get to it (user POV)

- Choose **New note** in the browser toolbar.
- Press `n` in the browser outside an editable field.

## Driving it with the browser

**Preconditions:** Doctor reports the expected loopback instance. The notes list has neither `Release checklist` nor `Discard me`.

1. Press the button named **New note**. The editor opens with focus in **Title**. Fill `Release checklist` in **Title** and `Record the build tag` in **Body**, then press **Save note**.
2. Capture the saved status. Open the **All notes** link, then the **Release checklist** link. Both saved fields show their original values; this readback, not the notification alone, is proof of persistence.
3. Return to the list, move focus out of the editor, and press `n`. Confirm a blank editor opens. Type `Discard me` and press **Cancel**. Reopen the list: **Release checklist** remains and **Discard me** is absent.
4. Retain the actions, editor readback and resulting list under the creation feature ID.

## Gotchas

- `n` types a letter when a textbox has focus. Record the shortcut route separately from the toolbar route.
- A draft appearing in the editor isn't persistence. Check the second user-facing view before cleanup.
