import { useEffect } from "preact/hooks";
import type { Profile } from "../domain/types";
import { useStore } from "../ui/context";
import { Workout } from "./Workout";

export function RestDay(props: { profile: Profile; day: string }) {
  const store = useStore();
  const session = store.restSession(props.profile.id, props.day);
  useEffect(() => {
    if (!session) store.openRestSession(props.profile.id, props.day);
  }, [store, props.profile.id, props.day, session?.id]);
  return session ? <Workout key={session.id} profile={props.profile} sessionId={session.id} /> : null;
}
