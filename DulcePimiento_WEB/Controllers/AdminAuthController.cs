using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace DulcePimiento_WEB.Controllers;

[ApiController]
[Route("api/admin/auth")]
public sealed class AdminAuthController(IConfiguration configuration) : ControllerBase
{
    [AllowAnonymous]
    [EnableRateLimiting("admin-login")]
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        var expectedPassword = configuration["Admin:Password"];
        if (string.IsNullOrWhiteSpace(expectedPassword))
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new
            {
                message = "Configura la variable de entorno Admin__Password antes de iniciar el panel."
            });
        }

        var suppliedBytes = Encoding.UTF8.GetBytes(request.Password ?? string.Empty);
        var expectedBytes = Encoding.UTF8.GetBytes(expectedPassword);
        if (suppliedBytes.Length != expectedBytes.Length ||
            !CryptographicOperations.FixedTimeEquals(suppliedBytes, expectedBytes))
        {
            return Unauthorized(new { message = "Contraseña incorrecta." });
        }

        var identity = new ClaimsIdentity(
            [new Claim(ClaimTypes.Name, "empleado")],
            CookieAuthenticationDefaults.AuthenticationScheme);
        var principal = new ClaimsPrincipal(identity);
        await HttpContext.SignInAsync(
            CookieAuthenticationDefaults.AuthenticationScheme,
            principal,
            new AuthenticationProperties { ExpiresUtc = DateTimeOffset.UtcNow.AddHours(6) });

        return NoContent();
    }

    [Authorize]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return NoContent();
    }

    public sealed record LoginRequest(string? Password);
}
