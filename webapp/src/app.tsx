import { useEffect } from "preact/hooks";
import { PROFILES } from "./domain/catalog";
import { applyTheme } from "./theme";
import type { SaludStore } from "./data/store";
import type { CloudSync } from "./data/sync";
import { Diet } from "./screens/Diet";
import { History } from "./screens/History";
import { Home } from "./screens/Home";
import { Methods } from "./screens/Methods";
import { ProfileSelect } from "./screens/ProfileSelect";
import { Progress } from "./screens/Progress";
import { Settings } from "./screens/Settings";
import { TrainingList } from "./screens/TrainingList";
import { Workout } from "./screens/Workout";
import { CloudContext, StoreContext, useStore } from "./ui/context";
import { useRoute } from "./ui/router";
import { useUpdateAvailable, applyUpdate } from "./updates";

function Routes() {
  const store = useStore();
  const route = useRoute();
  const profile = PROFILES.find((item) => item.id === store.settings.selectedProfileId);
  if (!profile) return <ProfileSelect />;
  switch (route.name) {
    case "home":
      return <Home profile={profile} />;
    case "training":
      return <TrainingList profile={profile} />;
    case "workout":
      return <Workout key={route.sessionId} profile={profile} sessionId={route.sessionId} />;
    case "history":
      return <History profile={profile} />;
    case "methods":
      return <Methods />;
    case "diet":
      return <Diet />;
    case "progress":
      return <Progress key={profile.id} profile={profile} />;
    case "settings":
      return <Settings />;
  }
}

function ThemeSync() {
  const theme = useStore().settings.theme;
  useEffect(() => applyTheme(theme), [theme]);
  return null;
}

function Banners() {
  const store = useStore();
  const updateAvailable = useUpdateAvailable();
  return (
    <>
      {store.saveError ? (
        <div class="banner banner-error" role="alert">
          {store.saveError}
        </div>
      ) : null}
      {updateAvailable ? (
        <button class="banner" onClick={applyUpdate} data-testid="update-banner">
          Nueva versión disponible · Toca para actualizar (tus datos se conservan)
        </button>
      ) : null}
    </>
  );
}

export function App(props: { store: SaludStore; cloud?: CloudSync | null }) {
  return (
    <StoreContext.Provider value={props.store}>
      <CloudContext.Provider value={props.cloud ?? null}>
        <ThemeSync />
        <Banners />
        <Routes />
      </CloudContext.Provider>
    </StoreContext.Provider>
  );
}
