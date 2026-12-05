import '../widgets/app_badge.dart';

/// Cómo se muestra el estado de una boleta o factura frente a SUNAT
/// (los mismos nombres que en el sistema web).
const Map<String, ({String label, AppBadgeType tipo})> estadosSunat = {
  'pendiente': (label: 'Por enviar', tipo: AppBadgeType.warning),
  'enviando': (label: 'Enviando', tipo: AppBadgeType.info),
  'aceptado': (label: 'Aceptado', tipo: AppBadgeType.success),
  'observado': (label: 'Con observaciones', tipo: AppBadgeType.success),
  'rechazado': (label: 'Rechazado', tipo: AppBadgeType.danger),
  'error': (label: 'Error de envío', tipo: AppBadgeType.danger),
  'anulado': (label: 'Anulado', tipo: AppBadgeType.neutral),
};

String estadoSunatLabel(Map? comprobante) {
  final estado = '${comprobante?['estado'] ?? ''}';
  return estadosSunat[estado]?.label ?? estado;
}

AppBadgeType estadoSunatTipo(Map? comprobante) =>
    estadosSunat['${comprobante?['estado'] ?? ''}']?.tipo ?? AppBadgeType.neutral;

/// La boleta o factura que hoy ampara la venta (o null si no tiene).
Map<String, dynamic>? comprobanteDe(Map? venta) {
  final c = venta?['comprobante'];
  return c is Map ? Map<String, dynamic>.from(c) : null;
}

/// "Boleta B001-00000001".
String nombreComprobante(Map c) => '${c['tipo_nombre'] ?? 'Comprobante'} ${c['documento'] ?? ''}'.trim();

/// Ya salió a SUNAT: la venta solo se corrige con una nota de crédito.
bool comprobanteBloqueaVenta(Map? c) => c != null && c['editable'] != true;
