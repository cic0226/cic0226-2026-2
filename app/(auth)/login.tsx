import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AuthShell, Button, ErrorNotice, Field } from '@/components/ui';
import { useAction } from '@/hooks/useAction';
import { authService } from '@/services/authService';
import { colors, ui } from '@/theme/theme';
export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const action = useAction();
  const submit = () => {
    void action.run(() => authService.login(email, senha));
  };
  return (
    <AuthShell
      title="Bem-vindo(a) de volta!"
      subtitle="Entre com suas credenciais para acessar sua conta."
    >
      <Field
        label="E-mail"
        placeholder="Digite seu e-mail"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        editable={!action.busy}
      />
      <Field
        label="Senha"
        placeholder="Digite sua senha"
        value={senha}
        onChangeText={setSenha}
        password
        autoCapitalize="none"
        autoComplete="current-password"
        editable={!action.busy}
        onSubmitEditing={submit}
        returnKeyType="go"
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/recuperar-senha')}
        style={{ alignSelf: 'flex-end', minHeight: 40, justifyContent: 'center' }}
      >
        <Text style={{ color: colors.pink, fontWeight: '600', fontSize: 13 }}>
          Esqueceu sua senha?
        </Text>
      </Pressable>
      <ErrorNotice message={action.error} />
      <Button title="Entrar" onPress={submit} busy={action.busy} />
      <Text style={[ui.caption, { textAlign: 'center' }]}>
        Sua sessão permanece conectada até você sair.
      </Text>
      <View style={[ui.row, { justifyContent: 'center', flexWrap: 'wrap' }]}>
        <Text style={ui.muted}>Ainda não tem uma conta?</Text>
        <Pressable
          onPress={() => router.push('/cadastro')}
          accessibilityRole="button"
          style={{ paddingVertical: 10 }}
        >
          <Text style={{ color: colors.brand, fontWeight: '700' }}>Cadastre-se</Text>
        </Pressable>
      </View>
    </AuthShell>
  );
}
