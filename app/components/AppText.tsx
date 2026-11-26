import React, { createContext, forwardRef, useContext } from 'react';
import {
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  type TextProps,
  type TextInputProps,
} from 'react-native';

export const SchriftfaktorContext = createContext(1);
const InTextContext = createContext(false);

function skaliere(style: TextProps['style'], faktor: number, grundgroesse?: number) {
  if (faktor === 1) return style;

  const form = StyleSheet.flatten(style);
  const groesse = form?.fontSize ?? grundgroesse;
  return [style, {
    fontSize: groesse === undefined ? undefined : groesse * faktor,
    lineHeight: form?.lineHeight === undefined ? undefined : form.lineHeight * faktor,
    letterSpacing: form?.letterSpacing === undefined ? undefined : form.letterSpacing * faktor,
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
