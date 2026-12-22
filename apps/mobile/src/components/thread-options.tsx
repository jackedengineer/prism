import type { ThreadView } from "@prism/client";
import { useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { useServices } from "@/app-context";
import { size, useTheme } from "@/theme";
import { Button } from "./button";
import { Field } from "./field";
import { Icon } from "./icon";
import { Sheet } from "./sheet";
import { Text } from "./text";

const MAX_TITLE = 200;

interface Props {
  view: ThreadView;
  title: string;
  /** The thread is gone: the screen has to show something else. */
  onDeleted: () => void;
}

/** Rename, pin or delete this thread. */
export function ThreadOptions(props: Props) {
  const { color } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Thread options"
        onPress={() => setOpen(true)}
        style={styles.key}
      >
        <Icon name="more" color={color.textMuted} />
      </Pressable>
      {open && <Options {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function Options(props: Props & { onClose: () => void }) {
  const { actions, app } = useServices();
  const { thread } = props.view;
  const { onClose } = props;
  const [title, setTitle] = useState(props.title);
  const [deleting, setDeleting] = useState(false);
  const save = (work: Promise<void>) =>
    void work.catch((err: unknown) => app.log.error("thread.save_failed", { err }));

  if (deleting) {
    return (
      <Sheet label="Delete this thread?" onClose={onClose}>
        <Text variant="lead" accessibilityRole="header">
          Delete this thread?
        </Text>
        <Text variant="ui" color="textSoft">
          Its questions and answers are deleted on every device. It can’t be undone.
        </Text>
        <Button
          kind="ink"
          label="Delete thread"
          onPress={() => {
            save(actions.delete(thread.id));
            onClose();
            props.onDeleted();
          }}
        />
        <Button label="Keep it" onPress={onClose} />
      </Sheet>
    );
  }

  return (
    <Sheet label="Thread options" onClose={onClose}>
      <Text variant="lead" accessibilityRole="header">
        Thread options
      </Text>
      <Field label="Name" value={title} maxLength={MAX_TITLE} onChangeText={setTitle} />
      <Button
        kind="main"
        label="Save name"
        disabled={!title.trim()}
        onPress={() => {
          const next = title.trim();
          if (next !== props.title) save(actions.rename(thread.id, next));
          onClose();
        }}
      />
      <Button
        label={thread.pinned ? "Unpin" : "Pin to the top"}
        onPress={() => {
          save(actions.pin(thread.id, !thread.pinned));
          onClose();
        }}
      />
      <Button label="Delete thread" onPress={() => setDeleting(true)} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  key: {
    width: size.tap.android,
    height: size.tap.android,
    alignItems: "center",
    justifyContent: "center",
  },
});
