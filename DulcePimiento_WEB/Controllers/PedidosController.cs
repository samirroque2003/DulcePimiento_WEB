using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace DulcePimiento_WEB.Controllers;

[ApiController]
[Route("api/pedidos")]
public sealed class PedidosController(IHttpClientFactory httpClientFactory) : ControllerBase
{
    private readonly HttpClient _apiClient = httpClientFactory.CreateClient("DulcePimentonApi");

    [Authorize]
    [HttpGet]
    public async Task<IActionResult> Get([FromQuery] int? id, CancellationToken cancellationToken)
    {
        var path = id.HasValue
            ? $"obtener_pedidos.php?id={id.Value}"
            : "obtener_pedidos.php";
        return await SendToApi(() => _apiClient.GetAsync(path, cancellationToken), cancellationToken);
    }

    [AllowAnonymous]
    [EnableRateLimiting("order-create")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateOrderRequest order, CancellationToken cancellationToken)
    {
        var codigoPedido = $"DP-{Convert.ToHexString(RandomNumberGenerator.GetBytes(12))}";
        var tokenAcceso = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
            .TrimEnd('=')
            .Replace('+', '-')
            .Replace('/', '_');
        var payload = new
        {
            codigo_pedido = codigoPedido,
            token_acceso = tokenAcceso,
            cliente_nombre = order.ClienteNombre,
            cliente_telefono = order.ClienteTelefono,
            detalle_pedido = order.DetallePedido,
            total = order.Total
        };

        try
        {
            using var response = await _apiClient.PostAsJsonAsync("crear_pedido.php", payload, cancellationToken);
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                return ForwardResponse(response, body);
            }

            var result = JsonNode.Parse(body)?.AsObject() ?? new JsonObject();
            result["codigo_pedido"] = codigoPedido;
            result["token_acceso"] = tokenAcceso;
            return new ContentResult
            {
                Content = result.ToJsonString(),
                ContentType = response.Content.Headers.ContentType?.ToString() ?? "application/json; charset=utf-8",
                StatusCode = (int)response.StatusCode
            };
        }
        catch (HttpRequestException)
        {
            return ApiUnavailable();
        }
        catch (System.Text.Json.JsonException)
        {
            return StatusCode(StatusCodes.Status502BadGateway, new { message = "La API PHP devolvió una respuesta inválida." });
        }
    }

    [AllowAnonymous]
    [EnableRateLimiting("customer-order-read")]
    [HttpPost("consultar")]
    public async Task<IActionResult> GetCustomerOrder([FromBody] CustomerOrderRequest request, CancellationToken cancellationToken)
    {
        return await SendToApi(
            () => _apiClient.PostAsJsonAsync("obtener_pedido_cliente.php", request, cancellationToken),
            cancellationToken);
    }

    [AllowAnonymous]
    [EnableRateLimiting("customer-order-cancel")]
    [HttpPost("cancelar")]
    public async Task<IActionResult> CancelCustomerOrder([FromBody] CustomerOrderRequest request, CancellationToken cancellationToken)
    {
        var payload = new
        {
            codigo_pedido = request.CodigoPedido,
            token_acceso = request.TokenAcceso,
            estado = "CANCELADO"
        };
        return await SendToApi(
            () => _apiClient.PostAsJsonAsync("cancelar_pedido_cliente.php", payload, cancellationToken),
            cancellationToken);
    }

    [Authorize]
    [HttpPost("estado")]
    public async Task<IActionResult> UpdateStatus([FromBody] UpdateOrderStatusRequest update, CancellationToken cancellationToken)
    {
        var payload = new { codigo_pedido = update.CodigoPedido, estado = update.Estado };
        return await SendToApi(() => _apiClient.PostAsJsonAsync("actualizar_estado.php", payload, cancellationToken), cancellationToken);
    }

    [Authorize]
    [HttpDelete("{codigoPedido}")]
    public async Task<IActionResult> Delete(string codigoPedido, CancellationToken cancellationToken)
    {
        if (!System.Text.RegularExpressions.Regex.IsMatch(codigoPedido, "^(DP-[A-F0-9]{24}|DP-\\d{3,})$"))
        {
            return BadRequest(new { message = "Código de pedido inválido." });
        }

        var path = $"eliminar_pedido.php?codigo_pedido={Uri.EscapeDataString(codigoPedido)}";
        return await SendToApi(() => _apiClient.DeleteAsync(path, cancellationToken), cancellationToken);
    }

    public sealed class CustomerOrderRequest
    {
        [Required, RegularExpression("^DP-[A-F0-9]{24}$")]
        [JsonPropertyName("codigo_pedido")]
        public string CodigoPedido { get; init; } = string.Empty;

        [Required, RegularExpression("^[A-Za-z0-9_-]{43}$")]
        [JsonPropertyName("token_acceso")]
        public string TokenAcceso { get; init; } = string.Empty;
    }

    private async Task<IActionResult> SendToApi(Func<Task<HttpResponseMessage>> send, CancellationToken cancellationToken)
    {
        try
        {
            using var response = await send();
            return await ForwardResponse(response, cancellationToken);
        }
        catch (HttpRequestException)
        {
            return StatusCode(StatusCodes.Status502BadGateway, new
            {
                message = "No se pudo conectar con la API PHP. Comprueba que Laragon esté iniciado y que Api:BaseUrl sea correcta."
            });
        }
    }

    public sealed class CreateOrderRequest
    {
        [Required, StringLength(120, MinimumLength = 2)]
        [JsonPropertyName("cliente_nombre")]
        public string ClienteNombre { get; init; } = string.Empty;

        [Required, RegularExpression("^\\d{8}$")]
        [JsonPropertyName("cliente_telefono")]
        public string ClienteTelefono { get; init; } = string.Empty;

        [Required, StringLength(2000, MinimumLength = 5)]
        [JsonPropertyName("detalle_pedido")]
        public string DetallePedido { get; init; } = string.Empty;

        [Range(typeof(decimal), "0.01", "100000")]
        [JsonPropertyName("total")]
        public decimal Total { get; init; }
    }

    public sealed class UpdateOrderStatusRequest
    {
        [Required, RegularExpression("^(DP-[A-F0-9]{24}|DP-\\d{3,})$")]
        [JsonPropertyName("codigo_pedido")]
        public string CodigoPedido { get; init; } = string.Empty;

        [Required, RegularExpression("^(PENDIENTE|PREPARANDO|RECIBIDO|CANCELADO)$")]
        [JsonPropertyName("estado")]
        public string Estado { get; init; } = string.Empty;
    }

    private IActionResult ApiUnavailable() => StatusCode(StatusCodes.Status502BadGateway, new
    {
        message = "No se pudo conectar con la API PHP. Comprueba que Laragon esté iniciado y que Api:BaseUrl sea correcta."
    });

    private IActionResult ForwardResponse(HttpResponseMessage response, string body) => new ContentResult
    {
        Content = body,
        ContentType = response.Content.Headers.ContentType?.ToString() ?? "application/json; charset=utf-8",
        StatusCode = (int)response.StatusCode
    };

    private async Task<IActionResult> ForwardResponse(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        return new ContentResult
        {
            Content = body,
            ContentType = response.Content.Headers.ContentType?.ToString() ?? "application/json; charset=utf-8",
            StatusCode = (int)response.StatusCode
        };
    }
}
