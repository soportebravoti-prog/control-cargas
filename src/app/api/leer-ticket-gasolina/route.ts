import { NextRequest, NextResponse } from 'next/server';

const MODELOS = ['gemini-3.8-flash', 'gemini-2.5-flash'];

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { litros: null, monto: null, error: 'Falta GEMINI_API_KEY en el servidor.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const imagenBase64: string = body?.imagenBase64 || '';
    if (!imagenBase64) {
      return NextResponse.json(
        { litros: null, monto: null, error: 'No llegó ninguna imagen del ticket.' },
        { status: 400 }
      );
    }

    let mimeType = 'image/jpeg';
    let dataLimpia = imagenBase64;
    const match = imagenBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (match) {
      mimeType = match[1];
      dataLimpia = match[2];
    }

    const prompt = `Lee este ticket de gasolina de México y responde ÚNICAMENTE con un objeto JSON válido (sin markdown ni texto extra) con este formato exacto:
{"litros": 35.42, "monto": 850.50}
Si algún dato no es legible o no aparece, pon null en ese campo.`;

    let ultimoError = 'No se pudo conectar con Gemini.';

    for (const modelo of MODELOS) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 18000);

      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: prompt },
                    { inline_data: { mime_type: mimeType, data: dataLimpia } },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0,
                responseMimeType: 'application/json',
              },
            }),
          }
        );

        if (!response.ok) {
          const detalleTexto = await response.text();
          try {
            const parsed = JSON.parse(detalleTexto);
            ultimoError = `${modelo} (${response.status}): ${parsed?.error?.message || detalleTexto}`;
          } catch {
            ultimoError = `${modelo} (${response.status}): ${detalleTexto.slice(0, 180)}`;
          }
          continue;
        }

        const resultado = await response.json();
        const textoCrudo: string =
          resultado?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const jsonLimpio = textoCrudo
          .replace(/```json/gi, '')
          .replace(/```/g, '')
          .trim();
        const datos = JSON.parse(jsonLimpio);

        const litrosNum =
          typeof datos.litros === 'number'
            ? datos.litros
            : datos.litros !== null && !Number.isNaN(Number(datos.litros))
            ? Number(datos.litros)
            : null;

        const montoNum =
          typeof datos.monto === 'number'
            ? datos.monto
            : datos.monto !== null && !Number.isNaN(Number(datos.monto))
            ? Number(datos.monto)
            : null;

        return NextResponse.json({
          litros: litrosNum,
          monto: montoNum,
          modeloUsado: modelo,
        });
      } catch (err) {
        ultimoError =
          err instanceof Error && err.name === 'AbortError'
            ? `${modelo}: Tiempo de espera agotado (18s).`
            : `${modelo}: ${err instanceof Error ? err.message : 'Error de red'}`;
      } finally {
        clearTimeout(timeoutId);
      }
    }

    return NextResponse.json(
      { litros: null, monto: null, error: ultimoError },
      { status: 502 }
    );
  } catch (error) {
    return NextResponse.json(
      {
        litros: null,
        monto: null,
        error: error instanceof Error ? error.message : 'Error interno al procesar el ticket.',
      },
      { status: 500 }
    );
  }
}