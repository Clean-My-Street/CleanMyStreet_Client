import { faMagnifyingGlass, faXmark } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-native-fontawesome";
import { JSX } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

export function SearchBar({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
}): JSX.Element {
  return (
    <View style={styles.container}>
      <FontAwesomeIcon icon={faMagnifyingGlass} size={13} color="#68706A" />
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#8A918C"
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel={placeholder}
      />
      {value.length > 0 && (
        <Pressable
          onPress={() => onChangeText("")}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
        >
          <FontAwesomeIcon icon={faXmark} size={13} color="#68706A" />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F3F5F3",
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 38,
    marginTop: 10,
    marginBottom: 4,
  },
  input: { flex: 1, color: "#17201A", fontSize: 13, paddingVertical: 8 },
});
