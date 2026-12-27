import { useCallback, useEffect, useMemo, useState } from 'react';
import { ThemeContext } from './themeContextDefinition';

export const ThemeProvider = ({ children }) => {
  const [theme, setThemeState] = useState('dark');

  const setTheme = useCallback((value) => {
    if (value === 'dark') {
      localStorage.setItem('theme', 'dark');
      setThemeState('dark');
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme('dark');
  }, [setTheme]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const value = useMemo(() => ({ theme, setTheme, toggleTheme }), [setTheme, theme, toggleTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

