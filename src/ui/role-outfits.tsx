import { skinText } from './glyphs';
import { creatorCommands, type RolePresetView } from './creator-state';

/** Dev-only role outfits. Demo builds alias this file to `role-outfits-stub.tsx`. */
export function RoleOutfits(props: { presets: readonly RolePresetView[] }) {
  if (props.presets.length === 0) return null;
  return (
    <div class="role-outfits">
      <p class="tb-heading">Role outfits</p>
      <div class="chips" role="listbox" aria-label="Role outfits">
        {props.presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            class="chip"
            onClick={() => creatorCommands.applyRolePreset(preset.id)}
          >
            {skinText(preset.label)}
          </button>
        ))}
      </div>
    </div>
  );
}
