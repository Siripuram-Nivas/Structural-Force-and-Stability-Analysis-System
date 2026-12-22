/** Shared Plotly theme so every chart matches the dark-mocha surface. */
export const CHART_COLORS = {
  bg: '#211A18',
  surface: '#302522',
  elevated: '#49372F',
  ink: '#F4F0ED',
  muted: '#BEB6B1',
  line: '#62534E',
  accent: '#DCD3EB',
  silver: '#C7C9CE',
  success: '#9BC9B0',
  warning: '#D99A91',
  gold: '#E2C9A0',
}

const FONT = { family: '"IBM Plex Mono", ui-monospace, monospace', size: 10.5, color: CHART_COLORS.muted }

export const baseLayout = {
  paper_bgcolor: 'rgba(0,0,0,0)',
  plot_bgcolor: 'rgba(0,0,0,0)',
  font: FONT,
  margin: { l: 52, r: 18, t: 28, b: 42 },
  hoverlabel: {
    bgcolor: '#302522',
    bordercolor: '#62534E',
    font: { family: '"Inter", sans-serif', size: 11.5, color: '#F4F0ED' },
  },
  legend: {
    orientation: 'h',
    x: 0,
    y: 1.12,
    font: { size: 10.5, color: CHART_COLORS.muted },
    bgcolor: 'rgba(0,0,0,0)',
  },
  xaxis: {
    gridcolor: 'rgba(98,83,78,0.30)',
    zerolinecolor: 'rgba(190,182,177,0.45)',
    linecolor: 'rgba(98,83,78,0.55)',
    tickfont: FONT,
    titlefont: { ...FONT, size: 10 },
    automargin: true,
  },
  yaxis: {
    gridcolor: 'rgba(98,83,78,0.30)',
    zerolinecolor: 'rgba(190,182,177,0.45)',
    linecolor: 'rgba(98,83,78,0.55)',
    tickfont: FONT,
    titlefont: { ...FONT, size: 10 },
    automargin: true,
  },
  colorway: [
    CHART_COLORS.accent,
    CHART_COLORS.success,
    CHART_COLORS.gold,
    CHART_COLORS.silver,
    CHART_COLORS.warning,
    '#8E7CC3',
  ],
}

export const baseConfig = {
  displayModeBar: false,
  responsive: true,
  displaylogo: false,
  scrollZoom: false,
}

export function axis(title, extra = {}) {
  return {
    title: { text: title, font: { ...FONT, size: 10 }, standoff: 8 },
    ...extra,
  }
}

/** Nested merge for the handful of layout keys that pages customise. */
export function mergeLayout(layout = {}) {
  const nested = ['xaxis', 'yaxis', 'legend', 'margin', 'font', 'hoverlabel']
  const merged = { ...baseLayout, ...layout }
  for (const key of nested) {
    merged[key] = { ...(baseLayout[key] || {}), ...(layout[key] || {}) }
  }
  return merged
}

/** A continuous colorscale from deep mocha through lavender to warm silver. */
export const MOCHA_COLORSCALE = [
  [0, '#2A1F1C'],
  [0.25, '#49372F'],
  [0.5, '#62534E'],
  [0.75, '#A79BB4'],
  [1, '#DCD3EB'],
]

export const DIVERGING_COLORSCALE = [
  [0, '#D99A91'],
  [0.5, '#302522'],
  [1, '#9BC9B0'],
]
