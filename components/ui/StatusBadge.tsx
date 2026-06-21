/**
 * StatusBadge.tsx
 * Coloured pill badge for entity/ticket statuses.
 * Used in: admin/profile, admin/form-builder, assessor screens, etc.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { Colors } from '../../constants/Theme';

type StatusConfig = { bg: string; text: string };

/** Default status → colour map. Extend via the `colorMap` prop. */
const DEFAULT_MAP: Record<string, StatusConfig> = {
  // Assessment / visit
  completed:   { bg: Colors.greenLight,  text: Colors.green },
  upcoming:    { bg: Colors.blueLight,   text: Colors.blue },
  in_progress: { bg: Colors.orangeLight, text: Colors.orange },
  pending:     { bg: Colors.yellowLight, text: Colors.yellow },
  // Tickets
  open:        { bg: Colors.orangeLight, text: Colors.orange },
  resolved:    { bg: Colors.greenLight,  text: Colors.green },
  closed:      { bg: Colors.bg,          text: Colors.gray },
  cancelled:   { bg: Colors.redLight,    text: Colors.red },
  // Form states
  published:   { bg: Colors.greenLight,  text: Colors.green },
  draft:       { bg: Colors.yellowLight, text: Colors.yellowDark },
};

interface Props {
  status: string;
  /** Override or extend the default colour map */
  colorMap?: Record<string, StatusConfig>;
}

export const StatusBadge = ({ status, colorMap }: Props) => {
  const map = { ...DEFAULT_MAP, ...colorMap };
  const c = map[status?.toLowerCase()] ?? { bg: Colors.bg, text: Colors.gray };
  return (
    <View style={{
      alignSelf: 'flex-start',
      backgroundColor: c.bg,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
    }}>
      <Text style={{ fontSize: 10, fontWeight: '700', color: c.text, textTransform: 'capitalize' }}>
        {status}
      </Text>
    </View>
  );
};
