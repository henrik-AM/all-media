import React, { createContext, forwardRef, useContext } from 'react';
import {
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  useWindowDimensions,
  type TextProps,
  type TextInputProps,
} from 'react-native';

export const SchriftfaktorContext = createContext(1);
const InTextContext = createContext(false);

/**
 * Ist die Schrift so groß (iPhone-Einstellung mal App-Einstellung), dass
 * Beschriftung und Wert nicht mehr nebeneinander passen? Dann untereinander und
 * ungekürzt, statt „Hinzu füge…“ (24.12.2026).
 */
export const useGrosseSchrift = () => useWindowDimensions().fontScale * useContext(SchriftfaktorContext) >= 1.3;

function skaliere(style: TextProps['style'], faktor: number, grundgroesse?: number) {
  if (faktor === 1) return style;

  const form = StyleSheet.flatten(style);
  const groesse = form?.fontSize ?? grundgroesse;
  // Kleine Beschriftungen sollen durch die kleinste Stufe nicht unlesbar werden.
  const groesseSkaliert = groesse === undefined ? undefined : Math.max(Math.min(groesse, 10), groesse * faktor);
  const effektiverFaktor = groesse && groesseSkaliert ? groesseSkaliert / groesse : faktor;
  return [style, {
    fontSize: groesseSkaliert,
    lineHeight: form?.lineHeight === undefined ? undefined : form.lineHeight * effektiverFaktor,
    letterSpacing: form?.letterSpacing === undefined ? undefined : form.letterSpacing * effektiverFaktor,
  }];
}

export const Text = forwardRef<React.ComponentRef<typeof NativeText>, TextProps>(
  ({ style, children, ...props }, ref) => {
    const faktor = useContext(SchriftfaktorContext);
    const verschachtelt = useContext(InTextContext);
    return (
      <NativeText {...props} ref={ref} style={skaliere(style, faktor, verschachtelt ? undefined : 14)}>
        {verschachtelt ? children : <InTextContext.Provider value>{children}</InTextContext.Provider>}
      </NativeText>
    );
  }
);

export const TextInput = forwardRef<React.ComponentRef<typeof NativeTextInput>, TextInputProps>(
  ({ style, ...props }, ref) => {
    const faktor = useContext(SchriftfaktorContext);
    return <NativeTextInput {...props} ref={ref} style={skaliere(style, faktor, 14)} />;
  }
);
