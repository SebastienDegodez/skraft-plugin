using Microsoft.Extensions.DependencyInjection;
using Orders.Application.Health;

namespace Orders.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services) =>
        services.AddScoped<CheckHealthUseCase>();
}
