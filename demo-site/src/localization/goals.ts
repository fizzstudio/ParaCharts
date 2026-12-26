// WHAT THE DESCRIPTIONS SHOULD SAY, by chart (charts.ts) and description
// (descriptions.ts), written as whole sentences by our translators (the
// fizzstudio/translation repo).
// By ChartSignal's language, so every kind of Spanish has the same ones,
// though they're written as in Mexico ("24.5"). The phrases should come as
// close to these as they can.
import { type ChartChoice } from './charts';

type Goals = Readonly<Record<string, string>>;
const GOALS: Readonly<Record<string, Readonly<Record<string, Goals>>>> = {
  de: {
    'median-age/line': {
      full: 'Dieses Liniendiagramm zeigt die Entwicklung des Medianalters in Vietnam im Laufe der Zeit, von 24,5 Jahren im Jahr 1950 auf 41,2 Jahre im Jahr 2050. Das Medianalter sinkt von 1950 bis 1970 und steigt bis 2050 wieder an. Im Jahr 1970 erreicht das Medianalter mit 18,2 Jahren seinen Tiefpunkt und im Jahr 2050 mit 41,2 Jahren seinen Höchststand.',
      orientation: 'Die y-Achse zeigt das Medianalter in Jahren. Die x-Achse stellt den zeitlichen Verlauf in Jahren dar. Das Diagramm enthält insgesamt 21 Datenpunkte.',
    },
    'china-gdp/line': {
      full: 'Dieses Liniendiagramm vergleicht die Verteilung des BIP der verschiedenen Wirtschaftssektoren in China im Laufe der Zeit, von 2008 bis 2018. Die drei Linien zeigen die Verteilung des BIP in den Bereichen Landwirtschaft, Industrie und Dienstleistungen. Industrie und Dienstleistungen liegen nahe beieinander, während die Landwirtschaft als Ausreißer darunter liegt. Alle drei Linien weisen im gesamten Diagramm einen ähnlichen Verlauf auf. Die Dienstleistungen beginnen als zweithöchste Linie, kreuzen die Industrie-Linie, berühren sie, entfernen sich wieder von ihr und enden als höchste Linie mit einem Abstand von etwa 12%.',
      orientation: 'Die y-Achse zeigt die Verteilung. Die x-Achse zeigt den Zeitraum in Jahren. Auf der x-Achse sind 11 Datenpunkte dargestellt.',
    },
    'greece-unemployment/column': {
      full: 'Dieses Säulendiagramm zeigt die Entwicklung der Arbeitslosenquote in Griechenland von rund 11,9% im Jahr 1999 auf rund 18,1% im Jahr 2019. Die Arbeitslosenquote sinkt von 1999 bis 2008 leicht, steigt bis 2013 stark an und sinkt anschließend bis 2019. Die Arbeitslosenquote erreicht 2008 ihren Tiefstand mit 7,76% und 2013 ihren Höchststand mit ungefähr 27,5%.',
      orientation: 'Die y-Achse zeigt die Arbeitslosenquote. Die x-Achse zeigt den Zeitraum in Jahren. Auf der x-Achse sind 21 Datenpunkte dargestellt.',
    },
    'share-price/waterfall': {
      full: 'Dieses Wasserfalldiagramm zeigt den Aktienkurs von Acme Corp von $10 im Jahr 2013 auf $12 im Jahr 2019, ein Anstieg um $2. Der größte Anstieg beträgt $12 im Jahr 2017, und der größte Rückgang beträgt $9 im Jahr 2015.',
      orientation: 'Die y-Achse zeigt den Aktienkurs US-Dollar. Die x-Achse zeigt den Zeitraum in Jahren. Auf der x-Achse sind 9 Datenpunkte dargestellt.',
    },
    'geyser/scatter': {
      full: 'Dieses Streudiagramm zeigt die Eruptionen des Old-Faithful-Geysirs und umfasst eine Datenreihe. Das Diagramm weist auf eine sehr starke positive Korrelation zwischen den beiden Variablen hin. Die Datenpunkte liegen auf der x-Achse (Eruptionsdauer in Minuten) zwischen 1,6 und 5,1 Minuten und auf der y-Achse (Zeit seit der letzten Eruption in Minuten) zwischen 43 und 96 Minuten. Das Diagramm weist zwei Cluster auf, wobei das größere 175 Datenpunkte umfasst.',
      orientation: 'Auf der x-Achse sind 272 Datenpunkte dargestellt.',
    },
    'universe/donut': {
      full: 'Dieses Ringdiagramm zeigt die Gesamtverteilung der Energie des Universums. Den größten Anteil macht die Dunkle Energie mit 73 % aus, gefolgt von der Dunklen Materie mit 23%. Die leuchtende Materie macht mit 0,4% den kleinsten Anteil aus. Die Grafik umfasst auch die nichtleutchtende Materie.',
      orientation: 'Das Diagramm besteht aus 4 Segmenten: Dunkle Energie, Dunkle Materie, Nichtleutchtende Materie und Leuchtende Materie.',
    },
  },
  es: {
    'median-age/line': {
      full: 'Este gráfico de líneas muestra la evolución de la edad mediana en Vietnam, desde los 24.5 años en 1950 hasta los 41.2 años en 2050. La edad mediana disminuye de 1950 a 1970 y luego aumenta hasta 2050. Alcanza su valor mínimo en 1970, con 18.2 años, y su valor máximo en 2050, con 41.2 años.',
      orientation: 'El eje y muestra la edad mediana en años. El eje x muestra el tiempo en años. El gráfico tiene 21 registros a lo largo del eje x.',
    },
    'china-gdp/line': {
      full: 'Este gráfico de líneas compara la evolución de la distribución del PIB por sectores económicos en China de 2008 a 2018. Las tres líneas muestran el porcentaje del PIB que corresponde a la agricultura, la industria y los servicios. Las líneas de industria y servicios están agrupadas, mientras que la de agricultura se sitúa muy por debajo, como caso atípico. Todas las líneas siguen trayectorias similares a lo largo de todo el gráfico. La línea de servicios comienza como la segunda más alta, cruza por encima de la de industria, la toca, se separa de ella y termina como la más alta, con una diferencia de alrededor del 12 %.',
    },
    'greece-unemployment/column': {
      full: 'Este gráfico de barras muestra la evolución de la tasa de desempleo en Grecia, desde alrededor del 11.9 % en 1999 hasta alrededor del 18.1 % en 2019. La tasa de desempleo desciende ligeramente de 1999 a 2008, aumenta bruscamente hasta 2013 y luego disminuye hasta 2019. Alcanza su valor mínimo en 2008, con un 7.76 %, y su valor máximo en 2013, con alrededor del 27.5 %.',
    },
    'share-price/waterfall': {
      full: 'Este gráfico de cascada muestra la evolución del precio de la acción de Acme Corp, desde 10 dólares en 2013 hasta 12 dólares en 2019, un aumento de 2 dólares. El mayor aumento es de 12 dólares en 2017 y la mayor disminución es de 9 dólares en 2015.',
    },
    'geyser/scatter': {
      full: 'Este gráfico de dispersión muestra las erupciones del géiser Old Faithful, con una serie de datos. El gráfico muestra una correlación positiva muy fuerte entre las variables. Los puntos de datos van de 1.6 a 5.1 minutos en el eje de la duración de la erupción y de 43 a 96 minutos en el eje del tiempo transcurrido desde la última erupción. El gráfico tiene dos grupos, y el más grande contiene 175 puntos.',
    },
    'universe/donut': {
      full: 'Este gráfico de anillo muestra la distribución total de la energía del universo. El sector más grande corresponde a la energía oscura, con un 73 %, seguido de la materia oscura, con un 23 %. El sector más pequeño corresponde a la materia luminosa, con un 0.4 %. El gráfico también incluye la materia no luminosa.',
    },
  },
};

/** The goals for a chart, by description. None, for most charts. */
export const goalsFor = (language: string, { data, type }: ChartChoice): Goals =>
  GOALS[language]?.[`${data}/${type}`] ?? {};
