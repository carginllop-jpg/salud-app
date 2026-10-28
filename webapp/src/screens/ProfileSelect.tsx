import { PROFILES } from "../domain/catalog";
import { useStore } from "../ui/context";
import { SectionLabel } from "../ui/components";
import { InstallHint } from "./InstallHint";

export function ProfileSelect() {
  const store = useStore();
  return (
    <div class="screen">
      <main class="content content-top profile-screen">
        <SectionLabel text="Perfil" dot />
        <h1 class="hero">¿Quién eres?</h1>
        <InstallHint />
        {/* Los perfiles van abajo, al alcance del pulgar. */}
        <div class="stack home-bottom">
          {PROFILES.map((profile) => (
            <button
              key={profile.id}
              class="profile-card"
              onClick={() => void store.selectProfile(profile.id)}
              data-testid={`profile-${profile.id}`}
              aria-label={`${profile.name} ${profile.emoji}`}
            >
              <span class="profile-emoji" aria-hidden="true">
                {profile.emoji}
              </span>
              <span class="profile-name">{profile.name}</span>
              <span class="tile-icon" aria-hidden="true">
                →
              </span>
            </button>
          ))}
          <p class="footnote">Cada perfil guarda sus entrenamientos y métricas por separado.</p>
        </div>
      </main>
    </div>
  );
}
