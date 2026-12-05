<?php

namespace App\Pdf;

use App\Models\Empresa;

/**
 * Cómo se ven los documentos impresos (comprobantes, notas de venta, compras…):
 * estilo, tipo y tamaño de letra, colores, logo, columnas, ancho del ticket y
 * mensaje al pie. Se guarda en la empresa activa; lo que falte toma el valor
 * de siempre.
 */
class DisenoDocumentos
{
    public const PREDETERMINADO = [
        'estilo' => 'moderno',
        'fuente' => 'dejavu-sans',
        'tamano_letra' => 10,
        'color' => '#2563eb',
        'color_texto' => '#1f2937',
        'color_secundario' => '#6b7280',
        'mostrar_logo' => true,
        'mostrar_contacto' => true,
        'mostrar_codigo' => true,
        'filas_minimas' => 8,
        'ticket_ancho' => 80,
        'mensaje_pie' => '¡Gracias por su preferencia!',
    ];

    public const ESTILOS = ['moderno', 'clasico', 'minimalista'];

    /** Las letras que trae el generador de PDF (con tildes y ñ). */
    public const FUENTES = [
        'dejavu-sans' => "'DejaVu Sans', sans-serif",
        'helvetica' => 'Helvetica, Arial, sans-serif',
        'dejavu-serif' => "'DejaVu Serif', serif",
        'times' => 'Times, serif',
        'courier' => 'Courier, monospace',
    ];

    public static function reglas(): array
    {
        $color = ['required', 'regex:/^#[0-9a-fA-F]{6}$/'];

        return [
            'estilo' => 'required|in:'.implode(',', self::ESTILOS),
            'fuente' => 'required|in:'.implode(',', array_keys(self::FUENTES)),
            'tamano_letra' => 'required|integer|min:8|max:12',
            'color' => $color,
            'color_texto' => $color,
            'color_secundario' => $color,
            'mostrar_logo' => 'required|boolean',
            'mostrar_contacto' => 'required|boolean',
            'mostrar_codigo' => 'required|boolean',
            'filas_minimas' => 'required|integer|min:0|max:15',
            'ticket_ancho' => 'required|integer|in:58,80',
            'mensaje_pie' => 'nullable|string|max:200',
        ];
    }

    /** El diseño guardado, completo. */
    public function actual(): array
    {
        return $this->completar(Empresa::activa()?->diseno_documentos ?? []);
    }

    public function guardar(array $diseno): array
    {
        $empresa = Empresa::activa() ?? throw new \InvalidArgumentException('Primero registra la empresa.');
        $empresa->forceFill(['diseno_documentos' => array_intersect_key($diseno, self::PREDETERMINADO)])->save();

        return $this->actual();
    }

    /**
     * Lo que llegue se completa con lo de siempre, y se le agregan los tonos que
     * salen del color principal: oscuro, suave (fondos), borde y el texto que se
     * lee sobre él.
     */
    public function completar(array $diseno): array
    {
        $diseno = array_intersect_key($diseno, self::PREDETERMINADO) + self::PREDETERMINADO;
        $color = $diseno['color'];

        return $diseno + [
            'color_oscuro' => $this->mezclar($color, '#000000', 0.18),
            'color_suave' => $this->mezclar($color, '#ffffff', 0.93),
            'color_borde' => $this->mezclar($color, '#ffffff', 0.75),
            'color_sobre' => $this->luminancia($color) > 0.6 ? '#111827' : '#ffffff',
            'fuente_css' => self::FUENTES[$diseno['fuente']] ?? self::FUENTES['dejavu-sans'],
        ];
    }

    /** $a con un poco de $b ($cuanto = 0 es $a, 1 es $b). */
    private function mezclar(string $a, string $b, float $cuanto): string
    {
        $x = sscanf($a, '#%02x%02x%02x');
        $y = sscanf($b, '#%02x%02x%02x');

        return sprintf('#%02x%02x%02x', ...array_map(fn ($i) => (int) round($x[$i] + ($y[$i] - $x[$i]) * $cuanto), [0, 1, 2]));
    }

    private function luminancia(string $hex): float
    {
        [$r, $g, $b] = array_map(function ($c) {
            $c /= 255;

            return $c <= 0.03928 ? $c / 12.92 : (($c + 0.055) / 1.055) ** 2.4;
        }, sscanf($hex, '#%02x%02x%02x'));

        return 0.2126 * $r + 0.7152 * $g + 0.0722 * $b;
    }
}
