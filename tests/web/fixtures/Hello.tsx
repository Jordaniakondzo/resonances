import styles from "./Hello.module.css";

export function Hello({ name }: { name: string }) {
  return <p className={styles.greeting}>Bonjour {name}</p>;
}
