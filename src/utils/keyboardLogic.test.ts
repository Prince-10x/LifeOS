import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterPaletteCommands,
  isEditableEventTarget,
  PALETTE_COMMANDS,
  resolveGoToModule,
} from './keyboardLogic.ts';

describe('Keyboard Navigation & Command Palette Logic', () => {
  it('resolves G-chord navigation keys to the expected LifeOS modules', () => {
    assert.equal(resolveGoToModule('d'), 'dashboard');
    assert.equal(resolveGoToModule('W'), 'workspace');
    assert.equal(resolveGoToModule('b'), 'databases');
    assert.equal(resolveGoToModule('a'), 'ai-assistant');
    assert.equal(resolveGoToModule('s'), 'settings');
    assert.equal(resolveGoToModule('z'), null);
  });

  it('filters command palette commands cleanly with or without ">" prefix', () => {
    assert.equal(filterPaletteCommands('').length, PALETTE_COMMANDS.length);
    const themeMatches = filterPaletteCommands('> theme');
    assert.equal(themeMatches.some((c) => c.id === 'cmd_toggle_theme'), true);
    const copilotMatches = filterPaletteCommands('copilot');
    assert.equal(copilotMatches.some((c) => c.moduleId === 'workspace'), true);
  });

  it('correctly skips shortcuts when focus is inside inputs, selects, or ProseMirror editors', () => {
    assert.equal(isEditableEventTarget({ tagName: 'INPUT' }), true);
    assert.equal(isEditableEventTarget({ tagName: 'textarea' }), true);
    assert.equal(isEditableEventTarget({ tagName: 'DIV', isContentEditable: true }), true);
    assert.equal(
      isEditableEventTarget({
        tagName: 'P',
        closest: (sel) => (sel.includes('.ProseMirror') ? {} : null),
      }),
      true
    );
    assert.equal(
      isEditableEventTarget({
        tagName: 'BUTTON',
        closest: () => null,
      }),
      false
    );
  });
});
